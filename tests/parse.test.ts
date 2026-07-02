import { describe, it, expect } from 'vitest'
import {
  parseCampaignYaml, parseEncountersYaml, parseMonsterYaml,
  parseNpcFile, parseThreads, serializeThreads,
} from '../src/schemas/parse.js'

describe('parseNpcFile', () => {
  it('parses frontmatter + body with defaults', () => {
    const raw = '---\nname: Mira\nrole: innkeeper\n---\nVoice: warm.'
    const npc = parseNpcFile(raw, 'mira')
    expect(npc).toMatchObject({ slug: 'mira', name: 'Mira', status: 'alive', improvised: false, tags: [] })
    expect(npc.body).toBe('Voice: warm.')
  })
  it('rejects missing name', () => {
    expect(() => parseNpcFile('---\nrole: x\n---\n', 'x')).toThrow()
  })
})

describe('threads', () => {
  it('round-trips checkboxes and tags', () => {
    const raw = '- [ ] Clear the cellar #cellar\n- [x] Find lodging\n'
    const threads = parseThreads(raw)
    expect(threads).toEqual([
      { done: false, text: 'Clear the cellar', tag: 'cellar' },
      { done: true, text: 'Find lodging', tag: undefined },
    ])
    expect(serializeThreads(threads)).toBe(raw)
  })
})

describe('yaml files', () => {
  it('parses encounters.yaml', () => {
    const encs = parseEncountersYaml(
      'encounters:\n  - slug: a\n    name: A\n    monsters:\n      - ref: goblin\n        count: 2\n')
    expect(encs[0].monsters[0]).toEqual({ ref: 'goblin', count: 2 })
  })
  it('rejects count 0', () => {
    expect(() => parseEncountersYaml(
      'encounters:\n  - slug: a\n    name: A\n    monsters:\n      - ref: goblin\n        count: 0\n')).toThrow()
  })
  it('parses campaign.yaml and monster yaml', () => {
    expect(parseCampaignYaml('name: T\nsystem: dnd5e\nparty: []\n').name).toBe('T')
    const m = parseMonsterYaml(
      'name: Rat\nsize: Small\ntype: beast\nac: 11\nhp: 5\nspeed: 20 ft.\n' +
      'abilities: {str: 5, dex: 12, con: 10, int: 2, wis: 10, cha: 4}\ncr: "0"\n', 'rat')
    expect(m.slug).toBe('rat')
    expect(m.actions).toEqual([])
  })
})
