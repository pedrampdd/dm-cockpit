import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile, readJsonIfExists } from '../lib/fsx.js'
import { CombatStateSchema, type CombatState, type PartyState } from '../schemas/state.js'

const combatFile = (dir: string) => join(dir, 'state', 'combat.json')

export async function saveCombat(dir: string, state: CombatState): Promise<void> {
  await atomicWriteFile(combatFile(dir), JSON.stringify(state, null, 2))
}

export async function loadCombat(dir: string): Promise<CombatState | null> {
  const raw = await readJsonIfExists<unknown>(combatFile(dir))
  return raw === null ? null : CombatStateSchema.parse(raw)
}

export async function clearCombat(dir: string): Promise<void> {
  await rm(combatFile(dir), { force: true })
}

export async function savePartyState(dir: string, state: PartyState): Promise<void> {
  await atomicWriteFile(join(dir, 'state', 'party.json'), JSON.stringify(state, null, 2))
}
