import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tempCampaign } from './helpers/tempCampaign.js'
import { saveGeneratedEncounter, saveGeneratedNpc } from '../src/ai/save.js'
import { loadCampaign } from '../src/campaign/loader.js'

describe('saveGeneratedNpc', () => {
  it('writes a valid npc file tagged improvised, avoiding slug collisions', async () => {
    const dir = tempCampaign()
    const gen = { name: 'Mira Tavernkeep', role: 'imposter', voice: 'oily', wants: 'the inn' }
    const path = await saveGeneratedNpc(dir, gen)
    expect(path).toBe('npcs/mira-tavernkeep-2.md') // collision with fixture NPC
    const c = await loadCampaign(dir)
    expect(c.problems).toEqual([])
    const saved = c.npcs.find((n) => n.slug === 'mira-tavernkeep-2')
    expect(saved).toMatchObject({ name: 'Mira Tavernkeep', improvised: true })
  })
})

describe('saveGeneratedEncounter', () => {
  it('appends to the adventure encounters.yaml and stays valid', async () => {
    const dir = tempCampaign()
    const gen = { name: 'Tunnel Ambush', monsters: [{ ref: 'goblin', count: 3 }], notes: 'Dark tunnel.' }
    const path = await saveGeneratedEncounter(dir, 'goblin-cellar', gen)
    expect(path).toBe('adventures/goblin-cellar/encounters.yaml')
    const c = await loadCampaign(dir)
    expect(c.problems).toEqual([])
    expect(c.adventures[0].encounters.map((e) => e.slug)).toEqual(['cellar-goblins', 'tunnel-ambush'])
  })
})
