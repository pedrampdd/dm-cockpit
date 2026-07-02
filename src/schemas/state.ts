import { z } from 'zod'

export const CharacterStateSchema = z.object({
  hp: z.number().int().min(0),
  conditions: z.array(z.string()).default([]),
  inventoryNotes: z.string().optional(),
})
export const PartyStateSchema = z.record(z.string(), CharacterStateSchema)

export const CombatantSchema = z.object({
  id: z.string(),
  name: z.string(),
  side: z.enum(['pc', 'foe']),
  initiative: z.number().int(),
  hp: z.number().int(),
  maxHp: z.number().int().positive(),
  ac: z.number().int(),
  conditions: z.array(z.string()).default([]),
  monsterRef: z.string().optional(),
})

export const CombatStateSchema = z.object({
  encounterName: z.string(),
  round: z.number().int().min(1),
  turnIndex: z.number().int().min(0),
  combatants: z.array(CombatantSchema),
})

export type PartyState = z.infer<typeof PartyStateSchema>
export type Combatant = z.infer<typeof CombatantSchema>
export type CombatState = z.infer<typeof CombatStateSchema>
