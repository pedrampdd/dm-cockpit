import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { createApp } from '../src/http/app.js'
import { createCtx } from '../src/http/ctx.js'
import { loadSrd } from '../src/srd/index.js'
import { tempCampaign } from './helpers/tempCampaign.js'

let app: Express
beforeEach(async () => {
  const ctx = createCtx({
    dir: tempCampaign(),
    srd: await loadSrd('fixtures/mini-srd'),
    claude: { binary: 'fixtures/fake-claude/claude-ok', model: 'sonnet', timeoutMs: 5000 },
    claudeStatus: { ok: true, version: 'fake' },
  })
  app = createApp(ctx)
})

describe('ai routes', () => {
  it('generates a typed result', async () => {
    process.env.FAKE_RESULT = JSON.stringify({ name: 'Yeska', role: 'candlemaker', voice: 'whispers', wants: 'safety' })
    const res = await request(app).post('/api/ai/generate')
      .send({ type: 'npc', hint: 'nervous', scene: 'the cellar' }).expect(200)
    expect(res.body.result.name).toBe('Yeska')
    delete process.env.FAKE_RESULT
  })

  it('maps AI failure to 502', async () => {
    process.env.FAKE_RESULT = 'garbage'
    await request(app).post('/api/ai/generate').send({ type: 'npc' }).expect(502)
    delete process.env.FAKE_RESULT
  })

  it('saves a generated npc and logs it', async () => {
    const res = await request(app).post('/api/ai/save')
      .send({ type: 'npc', data: { name: 'Yeska', role: 'candlemaker', voice: 'whispers', wants: 'safety' } })
      .expect(200)
    expect(res.body.file).toBe('npcs/yeska.md')
    const npcs = (await request(app).get('/api/npcs').expect(200)).body.npcs
    expect(npcs.some((n: { slug: string }) => n.slug === 'yeska')).toBe(true)
    const today = (await request(app).get('/api/session/today').expect(200)).body.lines
    expect(today.at(-1)).toContain('Saved improvised npc: Yeska')
  })

  it('saves a valid generated encounter', async () => {
    const res = await request(app).post('/api/ai/save')
      .send({
        type: 'encounter',
        adventure: 'goblin-cellar',
        data: { name: 'Ambush', monsters: [{ ref: 'goblin', count: 3 }], notes: 'They strike from the dark.' },
      })
      .expect(200)
    expect(res.body.file).toBe('adventures/goblin-cellar/encounters.yaml')
    const adv = (await request(app).get('/api/adventures/goblin-cellar').expect(200)).body.adventure
    expect(adv.encounters.some((e: { slug: string }) => e.slug === 'ambush')).toBe(true)
  })

  it('rejects an encounter with an unknown monster ref (422) and writes nothing', async () => {
    const res = await request(app).post('/api/ai/save')
      .send({
        type: 'encounter',
        adventure: 'goblin-cellar',
        data: { name: 'Bad Fight', monsters: [{ ref: 'goblin-boss', count: 1 }], notes: 'nope' },
      })
      .expect(422)
    expect(res.body.error).toContain('goblin-boss')
    const adv = (await request(app).get('/api/adventures/goblin-cellar').expect(200)).body.adventure
    expect(adv.encounters.map((e: { slug: string }) => e.slug)).toEqual(['cellar-goblins'])
  })

  it('rejects an encounter for a nonexistent adventure (404)', async () => {
    await request(app).post('/api/ai/save')
      .send({
        type: 'encounter',
        adventure: 'no-such-adventure',
        data: { name: 'Ghost Fight', monsters: [{ ref: 'goblin', count: 1 }], notes: 'nope' },
      })
      .expect(404)
  })
})
