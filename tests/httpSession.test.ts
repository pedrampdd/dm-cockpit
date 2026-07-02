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

describe('session routes', () => {
  it('start is idempotent; log lines appear in today', async () => {
    expect((await request(app).post('/api/session/start').expect(200)).body.created).toBe(true)
    expect((await request(app).post('/api/session/start').expect(200)).body.created).toBe(false)
    await request(app).post('/api/session/log').send({ text: 'Party met Mira' }).expect(204)
    const today = await request(app).get('/api/session/today').expect(200)
    expect(today.body.lines.at(-1)).toContain('Party met Mira')
  })

  it('end proposes an AI recap; confirm writes recap + threads', async () => {
    await request(app).post('/api/session/start')
    process.env.FAKE_RESULT = JSON.stringify({
      recap: 'The party took the cellar job.',
      completedThreads: [0],
      newThreads: ['Explore the smuggler tunnel'],
    })
    const proposal = await request(app).post('/api/session/end').expect(200)
    expect(proposal.body.recap).toContain('cellar job')
    delete process.env.FAKE_RESULT
    await request(app).post('/api/session/end/confirm').send(proposal.body).expect(204)
    const threads = (await request(app).get('/api/threads').expect(200)).body.threads
    expect(threads[0].done).toBe(true)
    expect(threads.at(-1).text).toBe('Explore the smuggler tunnel')
    const today = (await request(app).get('/api/session/today')).body.lines
    expect(today.at(-1)).toContain('Session ended')
  })
})
