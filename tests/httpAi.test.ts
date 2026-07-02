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
})
