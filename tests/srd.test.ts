import { describe, it, expect } from 'vitest'
import { loadSrd, mergeMonsters, searchByName } from '../src/srd/index.js'
import type { Monster } from '../src/schemas/monster.js'

describe('srd', () => {
  it('loads and validates the mini dataset', async () => {
    const srd = await loadSrd('fixtures/mini-srd')
    expect(srd.monsters.map((m) => m.slug)).toEqual(['goblin', 'shadow'])
    expect(srd.spells[0].slug).toBe('fire-bolt')
    expect(srd.conditions).toHaveLength(2)
  })

  it('homebrew shadows SRD monsters by slug', async () => {
    const srd = await loadSrd('fixtures/mini-srd')
    const homebrew = [{ ...srd.monsters[0], name: 'House Goblin' }] as Monster[]
    const merged = mergeMonsters(srd.monsters, homebrew)
    expect(merged.filter((m) => m.slug === 'goblin')).toHaveLength(1)
    expect(merged.find((m) => m.slug === 'goblin')?.name).toBe('House Goblin')
  })

  it('search ranks startsWith before contains, empty query returns nothing', async () => {
    const items = [{ name: 'Shadow' }, { name: 'Goblin' }, { name: 'Shadow Demon' }, { name: 'Marsh Shadow' }]
    expect(searchByName(items, 'shad').map((i) => i.name)).toEqual(['Shadow', 'Shadow Demon', 'Marsh Shadow'])
    expect(searchByName(items, '')).toEqual([])
  })
})
