import { z } from 'zod'

export const NpcFrontmatterSchema = z.object({
  name: z.string().min(1),
  role: z.string().optional(),
  location: z.string().optional(),
  status: z.enum(['alive', 'dead', 'missing', 'unknown']).default('alive'),
  statblock: z.string().optional(),
  improvised: z.boolean().default(false),
  tags: z.array(z.string()).default([]),
})

export const LocationFrontmatterSchema = z.object({
  name: z.string().min(1),
  region: z.string().optional(),
  tags: z.array(z.string()).default([]),
})

export const EncounterSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  scene: z.string().optional(),
  monsters: z.array(z.object({ ref: z.string().min(1), count: z.number().int().min(1) })).min(1),
  notes: z.string().optional(),
})

export const EncountersFileSchema = z.object({ encounters: z.array(EncounterSchema).default([]) })

export const ThreadSchema = z.object({
  done: z.boolean(),
  text: z.string().min(1),
  tag: z.string().optional(),
})

export type Npc = z.infer<typeof NpcFrontmatterSchema> & { slug: string; body: string }
export type Location = z.infer<typeof LocationFrontmatterSchema> & { slug: string; body: string }
export type Encounter = z.infer<typeof EncounterSchema>
export type Thread = z.infer<typeof ThreadSchema>
