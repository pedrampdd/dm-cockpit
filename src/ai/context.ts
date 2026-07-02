import type { Campaign } from '../campaign/loader.js'

export function buildContext(campaign: Campaign, logTail: string[], sceneHint?: string): string {
  const party = campaign.meta.party
    .map((p) => {
      const st = campaign.partyState[p.character]
      const hp = st ? `${st.hp}/${p.maxHp} hp` : `${p.maxHp} hp`
      const conds = st && st.conditions.length ? `, ${st.conditions.join('/')}` : ''
      return `${p.character} (${p.class} ${p.level}, ${hp}${conds})`
    })
    .join('; ')
  const threads = campaign.threads.filter((t) => !t.done).map((t) => `- ${t.text}`).join('\n')
  const npcs = campaign.npcs.slice(0, 12).map((n) => `- ${n.name} (${n.role ?? 'npc'}, ${n.status})`).join('\n')
  return [
    `CAMPAIGN: ${campaign.meta.name} (D&D 5e)`,
    `PARTY: ${party || 'unknown'}`,
    sceneHint ? `CURRENT SCENE: ${sceneHint}` : '',
    threads ? `OPEN THREADS:\n${threads}` : '',
    npcs ? `KNOWN NPCS:\n${npcs}` : '',
    logTail.length ? `TONIGHT SO FAR:\n${logTail.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}
