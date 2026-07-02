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
    claudeStatus: { ok: true, version: 'fake 1.0' },
  })
  app = createApp(ctx)
})

describe('content routes', () => {
  it('GET /api/status reports campaign, ai and problem count', async () => {
    const res = await request(app).get('/api/status').expect(200)
    expect(res.body).toEqual({
      campaign: 'Test Campaign',
      ai: { ok: true, version: 'fake 1.0', model: 'sonnet' },
      problems: 0,
    })
  })

  it('GET /api/campaign returns meta + party state', async () => {
    const res = await request(app).get('/api/campaign').expect(200)
    expect(res.body.meta.party).toHaveLength(2)
    expect(res.body.partyState.Tam.hp).toBe(12)
  })

  it('GET /api/adventures/:slug returns full adventure, 404 for unknown', async () => {
    const res = await request(app).get('/api/adventures/goblin-cellar').expect(200)
    expect(res.body.adventure.scenes).toHaveLength(2)
    expect(res.body.adventure.encounters[0].slug).toBe('cellar-goblins')
    await request(app).get('/api/adventures/nope').expect(404)
  })

  it('PATCH /api/threads toggles and persists', async () => {
    await request(app).patch('/api/threads').send({ index: 0, done: true }).expect(200)
    const res = await request(app).get('/api/threads').expect(200)
    expect(res.body.threads[0].done).toBe(true)
  })

  it('rules search merges homebrew over SRD', async () => {
    const res = await request(app).get('/api/rules/monsters?q=cellar').expect(200)
    expect(res.body.monsters.map((m: { slug: string }) => m.slug)).toEqual(['cellar-rat'])
    const all = await request(app).get('/api/rules/conditions').expect(200)
    expect(all.body.conditions).toHaveLength(2)
  })

  it('unknown /api path returns JSON 404, invalid body returns 422', async () => {
    await request(app).get('/api/nope').expect(404)
    await request(app).patch('/api/threads').send({ index: 'zero', done: true }).expect(422)
  })
})
