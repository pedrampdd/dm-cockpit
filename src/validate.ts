import { loadCampaign, type Problem } from './campaign/loader.js'
import { loadSrd, mergeMonsters } from './srd/index.js'

export async function runValidate(dir: string, srdDir: string): Promise<number> {
  const [campaign, srd] = await Promise.all([loadCampaign(dir), loadSrd(srdDir)])
  const problems: Problem[] = [...campaign.problems]
  const monsterSlugs = new Set(mergeMonsters(srd.monsters, campaign.homebrew).map((m) => m.slug))
  const locationSlugs = new Set(campaign.locations.map((l) => l.slug))

  for (const adv of campaign.adventures) {
    for (const enc of adv.encounters) {
      for (const m of enc.monsters) {
        if (!monsterSlugs.has(m.ref)) {
          problems.push({
            file: `adventures/${adv.slug}/encounters.yaml`,
            message: `unknown monster ref "${m.ref}" in encounter "${enc.slug}"`,
          })
        }
      }
    }
  }
  for (const npc of campaign.npcs) {
    if (npc.location && !locationSlugs.has(npc.location)) {
      problems.push({ file: `npcs/${npc.slug}.md`, message: `unknown location "${npc.location}"` })
    }
    if (npc.statblock && !monsterSlugs.has(npc.statblock)) {
      problems.push({ file: `npcs/${npc.slug}.md`, message: `unknown statblock "${npc.statblock}"` })
    }
  }

  if (problems.length === 0) {
    console.log(`✓ ${dir}: campaign is valid`)
    return 0
  }
  for (const p of problems) console.error(`✗ ${p.file}: ${p.message}`)
  return 1
}
