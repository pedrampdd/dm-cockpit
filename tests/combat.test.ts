import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addCombatant, createCombat, nextTurn, removeCombatant, summarize,
  withCondition, withDamage, withHeal, withInitiative, withoutCondition,
  type NewCombatant,
} from '../src/combat/engine.js'
import { clearCombat, loadCombat, saveCombat, savePartyState } from '../src/combat/store.js'

const nc = (name: string, initiative: number, hp = 10, side: 'pc' | 'foe' = 'foe'): NewCombatant =>
  ({ name, side, initiative, hp, maxHp: hp, ac: 12, conditions: [] })

describe('createCombat', () => {
  it('sorts by initiative desc and assigns unique ids', () => {
    const s = createCombat('Test', [nc('Goblin', 5), nc('Brynn', 15, 28, 'pc'), nc('Goblin', 12)])
    expect(s.combatants.map((c) => c.id)).toEqual(['brynn', 'goblin', 'goblin-2'])
    expect(s.round).toBe(1)
    expect(s.turnIndex).toBe(0)
  })
})

describe('hp and conditions', () => {
  const s = createCombat('Test', [nc('Goblin', 10, 7)])
  it('clamps damage at 0 and heal at maxHp', () => {
    expect(withDamage(s, 'goblin', 99).combatants[0].hp).toBe(0)
    expect(withHeal(withDamage(s, 'goblin', 5), 'goblin', 99).combatants[0].hp).toBe(7)
  })
  it('adds conditions without duplicates and removes them', () => {
    const c1 = withCondition(withCondition(s, 'goblin', 'restrained'), 'goblin', 'restrained')
    expect(c1.combatants[0].conditions).toEqual(['restrained'])
    expect(withoutCondition(c1, 'goblin', 'restrained').combatants[0].conditions).toEqual([])
  })
})

describe('turns', () => {
  it('advances, skips the dead, wraps into a new round', () => {
    let s = createCombat('Test', [nc('A', 20), nc('B', 15), nc('C', 10)])
    s = withDamage(s, 'b', 99)
    s = nextTurn(s) // skips b (dead) -> c
    expect(s.combatants[s.turnIndex].id).toBe('c')
    s = nextTurn(s) // wraps -> a, round 2
    expect(s.combatants[s.turnIndex].id).toBe('a')
    expect(s.round).toBe(2)
  })
  it('re-sorting via initiative keeps the active combatant active', () => {
    let s = createCombat('Test', [nc('A', 20), nc('B', 15)])
    s = nextTurn(s) // active: b
    s = withInitiative(s, 'b', 30) // b moves to slot 0
    expect(s.combatants[s.turnIndex].id).toBe('b')
  })
  it('add/remove keep the active combatant and clamp the index', () => {
    let s = createCombat('Test', [nc('A', 20), nc('B', 15)])
    s = nextTurn(s) // active: b
    s = addCombatant(s, nc('C', 25))
    expect(s.combatants[s.turnIndex].id).toBe('b')
    s = removeCombatant(s, 'b')
    expect(s.turnIndex).toBe(0)
  })
})

describe('summarize', () => {
  it('names the down and the standing', () => {
    const s = withDamage(createCombat('Cellar Goblins', [nc('Goblin', 10, 7), nc('Brynn', 15, 28, 'pc')]), 'goblin', 7)
    expect(summarize(s)).toBe('Combat ended (Cellar Goblins, round 1). Down: Goblin. Standing: Brynn 28/28.')
  })
})

describe('store', () => {
  it('round-trips and clears combat.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'combat-'))
    const s = createCombat('Test', [nc('Goblin', 10)])
    await saveCombat(dir, s)
    expect(await loadCombat(dir)).toEqual(s)
    await clearCombat(dir)
    expect(await loadCombat(dir)).toBeNull()
  })
  it('savePartyState writes state/party.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'combat-'))
    await savePartyState(dir, { Brynn: { hp: 18, conditions: ['poisoned'] } })
    const raw = JSON.parse(await readFile(join(dir, 'state', 'party.json'), 'utf8'))
    expect(raw.Brynn.hp).toBe(18)
  })
})
