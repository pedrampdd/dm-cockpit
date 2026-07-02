import type {
  Adventure, AdventureSummary, CampaignInfo, CombatState, Condition, GenerateType,
  Location, Monster, Npc, RecapProposal, Spell, Status, Thread,
} from './types'

async function j<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init ? { ...init, headers: { 'Content-Type': 'application/json' } } : undefined)
  if (res.status === 204) return undefined as T
  const body: unknown = await res.json()
  if (!res.ok) throw new Error((body as { error?: string }).error ?? res.statusText)
  return body as T
}
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })
const patch = (body: unknown) => ({ method: 'PATCH', body: JSON.stringify(body) })

export const api = {
  status: () => j<Status>('/api/status'),
  campaign: () => j<CampaignInfo>('/api/campaign'),
  adventures: () => j<{ adventures: AdventureSummary[] }>('/api/adventures'),
  adventure: (slug: string) => j<{ adventure: Adventure }>(`/api/adventures/${slug}`),
  npcs: () => j<{ npcs: Npc[] }>('/api/npcs'),
  locations: () => j<{ locations: Location[] }>('/api/locations'),
  threads: () => j<{ threads: Thread[] }>('/api/threads'),
  toggleThread: (index: number, done: boolean) => j<{ threads: Thread[] }>('/api/threads', patch({ index, done })),
  rules: {
    monsters: (q: string) => j<{ monsters: Monster[] }>(`/api/rules/monsters?q=${encodeURIComponent(q)}`),
    spells: (q: string) => j<{ spells: Spell[] }>(`/api/rules/spells?q=${encodeURIComponent(q)}`),
    conditions: (q: string) => j<{ conditions: Condition[] }>(`/api/rules/conditions?q=${encodeURIComponent(q)}`),
  },
  combat: () => j<{ combat: CombatState | null }>('/api/combat'),
  startCombat: (payload: {
    encounter?: { adventure: string; slug: string }
    adhoc?: { name: string; monsters: { ref: string; count: number }[] }
    initiative?: Record<string, number>
  }) => j<{ combat: CombatState }>('/api/combat/start', post(payload)),
  patchCombat: (payload: Record<string, unknown>) => j<{ combat: CombatState }>('/api/combat', patch(payload)),
  endCombat: () => j<{ summary: string }>('/api/combat/end', post({})),
  session: {
    start: () => j<{ file: string; created: boolean }>('/api/session/start', post({})),
    log: (text: string) => j<void>('/api/session/log', post({ text })),
    today: () => j<{ lines: string[] }>('/api/session/today'),
    end: () => j<RecapProposal>('/api/session/end', post({})),
    confirm: (proposal: RecapProposal) => j<void>('/api/session/end/confirm', post(proposal)),
  },
  aiGenerate: (payload: { type: GenerateType; hint?: string; scene?: string }) =>
    j<{ result: unknown }>('/api/ai/generate', post(payload)),
  aiSave: (payload: { type: 'npc'; data: unknown } | { type: 'encounter'; adventure: string; data: unknown }) =>
    j<{ file: string }>('/api/ai/save', post(payload)),
}
