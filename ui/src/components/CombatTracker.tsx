import type { CombatState } from '../types'

export function CombatTracker(props: { combat: CombatState; onChanged: (c: CombatState | null) => void }) {
  void props
  return <p className="text-zinc-500">Combat tracker arrives in Task 16.</p>
}
