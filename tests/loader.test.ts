import { describe, it, expect } from 'vitest'
import { loadCampaign } from '../src/campaign/loader.js'

describe('loadCampaign', () => {
  it('loads the fixture campaign without problems', async () => {
    const c = await loadCampaign('fixtures/test-campaign')
    expect(c.problems).toEqual([])
    expect(c.meta.name).toBe('Test Campaign')
    expect(c.npcs.map((n) => n.slug)).toEqual(['mira-tavernkeep'])
    expect(c.locations.map((l) => l.slug)).toEqual(['rusty-flagon'])
    expect(c.adventures[0].title).toBe('The Goblin Cellar')
    expect(c.adventures[0].scenes.map((s) => s.id)).toEqual(['scene-1-the-job', 'scene-2-the-cellar'])
    expect(c.adventures[0].encounters[0].slug).toBe('cellar-goblins')
    expect(c.homebrew[0].slug).toBe('cellar-rat')
    expect(c.threads).toHaveLength(2)
    expect(c.partyState['Tam'].hp).toBe(12)
  })

  it('collects problems from broken files and keeps going', async () => {
    const c = await loadCampaign('fixtures/broken-campaign')
    expect(c.meta.name).toBe('Broken Campaign')
    expect(c.problems.map((p) => p.file).sort()).toEqual([
      'adventures/bad/encounters.yaml',
      'npcs/broken.md',
    ])
  })

  it('reports a missing campaign.yaml as a problem, not a crash', async () => {
    const c = await loadCampaign('fixtures')
    expect(c.problems.some((p) => p.file === 'campaign.yaml')).toBe(true)
  })
})
