import { z } from 'zod'

export const NpcGenSchema = z.object({
  name: z.string().min(1),
  role: z.string(),
  voice: z.string(),
  wants: z.string(),
  knows: z.string().optional(),
  secret: z.string().optional(),
})

export const EncounterGenSchema = z.object({
  name: z.string().min(1),
  monsters: z.array(z.object({ ref: z.string(), count: z.number().int().min(1) })).min(1),
  notes: z.string(),
})

export const LootGenSchema = z.object({
  items: z.array(z.object({ name: z.string(), desc: z.string() })).min(1),
})

export const NamesGenSchema = z.object({ names: z.array(z.string()).min(3) })

export const RulingGenSchema = z.object({ ruling: z.string(), reference: z.string().optional() })

export const ImprovGenSchema = z.object({ answer: z.string() })

export const RecapGenSchema = z.object({
  recap: z.string().min(1),
  completedThreads: z.array(z.number().int().min(0)).default([]),
  newThreads: z.array(z.string()).default([]),
})

export type NpcGen = z.infer<typeof NpcGenSchema>
export type EncounterGen = z.infer<typeof EncounterGenSchema>
export type LootGen = z.infer<typeof LootGenSchema>
export type NamesGen = z.infer<typeof NamesGenSchema>
export type RulingGen = z.infer<typeof RulingGenSchema>
export type ImprovGen = z.infer<typeof ImprovGenSchema>
export type RecapGen = z.infer<typeof RecapGenSchema>
