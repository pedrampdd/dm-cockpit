import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createApp } from '../src/http/app.js'
import { createCtx } from '../src/http/ctx.js'
import { loadSrd } from '../src/srd/index.js'
import { tempCampaign } from './helpers/tempCampaign.js'

let app: Express
let dir: string
beforeEach(async () => {
  dir = tempCampaign()
  const ctx = createCtx({
    dir,
    srd: await loadSrd('fixtures/mini-srd'),
    claude: { binary: 'fixtures/fake-claude/claude-ok', model: 'sonnet', timeoutMs: 5000 },
    claudeStatus: { ok: true, version: 'fake' },
  })
  app = createApp(ctx)
})

const start = () =>
  request(app).post('/api/combat/start').send({
    encounter: { adventure: 'goblin-cellar', slug: 'cellar-goblins' },
    initiative: { Brynn: 15, Tam: 8, 'Goblin 1': 12, 'Goblin 2': 5 },
  })

describe('combat routes', () => {
  it('starts from an encounter: roster + monsters, given initiative, persisted', async () => {
    const res = await start().expect(200)
    expect(res.body.combat.combatants.map((c: { id: string }) => c.id))
      .toEqual(['brynn', 'goblin-1', 'tam', 'goblin-2'])
    // Tam enters at current hp from party.json (12), not maxHp
    expect(res.body.combat.combatants.find((c: { id: string }) => c.id === 'tam').hp).toBe(12)
    const persisted = JSON.parse(await readFile(join(dir, 'state', 'combat.json'), 'utf8'))
    expect(persisted.encounterName).toBe('Cellar Goblins')
    await start().expect(409)
  })

  it('applies damage and turn advance via PATCH, persisting every change', async () => {
    await start()
    const dmg = await request(app).patch('/api/combat')
      .send({ action: 'damage', id: 'goblin-1', amount: 7 }).expect(200)
    expect(dmg.body.combat.combatants.find((c: { id: string }) => c.id === 'goblin-1').hp).toBe(0)
    const next = await request(app).patch('/api/combat').send({ action: 'next' }).expect(200)
    expect(next.body.combat.turnIndex).toBe(2) // skips dead goblin-1
  })

  it('rejects unknown monster refs and missing combat', async () => {
    await request(app).post('/api/combat/start')
      .send({ adhoc: { name: 'X', monsters: [{ ref: 'tarrasque', count: 1 }] } }).expect(422)
    await request(app).patch('/api/combat').send({ action: 'next' }).expect(404)
  })

  it('end logs a summary, clears state, and syncs PC hp back to party.json', async () => {
    await start()
    await request(app).patch('/api/combat').send({ action: 'damage', id: 'brynn', amount: 10 }).expect(200)
    const res = await request(app).post('/api/combat/end').expect(200)
    expect(res.body.summary).toContain('Combat ended (Cellar Goblins')
    expect((await request(app).get('/api/combat')).body.combat).toBeNull()
    const today = await request(app).get('/api/session/today').expect(200)
    expect(today.body.lines.some((l: string) => l.includes('Combat ended'))).toBe(true)
    const party = JSON.parse(await readFile(join(dir, 'state', 'party.json'), 'utf8'))
    expect(party.Brynn.hp).toBe(18) // 28 - 10, written back on end
    expect(party.Tam.hp).toBe(12) // untouched PC keeps current value
  })

  it('preserves pre-existing PC conditions across combat (seeded from party.json, not wiped on end)', async () => {
    const res = await start().expect(200)
    // Tam is "poisoned" in party.json before combat — must show in the tracker, not enter blank
    const tam = res.body.combat.combatants.find((c: { id: string }) => c.id === 'tam')
    expect(tam.conditions).toEqual(['poisoned'])
    await request(app).post('/api/combat/end').expect(200)
    // end-writeback round-trips pc.conditions, so party.json must still show Tam poisoned
    const party = JSON.parse(await readFile(join(dir, 'state', 'party.json'), 'utf8'))
    expect(party.Tam.conditions).toEqual(['poisoned'])
  })
})
