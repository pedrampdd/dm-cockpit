import { z } from 'zod'

const NamedSchema = z.object({ name: z.string(), desc: z.string() })

export const AbilitiesSchema = z.object({
  str: z.number().int(), dex: z.number().int(), con: z.number().int(),
  int: z.number().int(), wis: z.number().int(), cha: z.number().int(),
})

export const MonsterSchema = z.object({
  slug: z.string().min(1),
  name: z.string().min(1),
  size: z.string(),
  type: z.string(),
  alignment: z.string().optional(),
  ac: z.number().int(),
  acNote: z.string().optional(),
  hp: z.number().int().positive(),
  hitDice: z.string().optional(),
  speed: z.string(),
  abilities: AbilitiesSchema,
  saves: z.string().optional(),
  skills: z.string().optional(),
  vulnerabilities: z.string().optional(),
  resistances: z.string().optional(),
  immunities: z.string().optional(),
  conditionImmunities: z.string().optional(),
  senses: z.string().optional(),
  languages: z.string().optional(),
  cr: z.string(),
  traits: z.array(NamedSchema).default([]),
  actions: z.array(NamedSchema).default([]),
  reactions: z.array(NamedSchema).default([]),
  legendaryActions: z.array(NamedSchema).default([]),
})

export const SpellSchema = z.object({
  slug: z.string(), name: z.string(),
  level: z.number().int().min(0).max(9),
  school: z.string(), castingTime: z.string(), range: z.string(),
  components: z.string(), duration: z.string(), desc: z.string(),
})

export const ConditionSchema = z.object({ slug: z.string(), name: z.string(), desc: z.string() })

export type Monster = z.infer<typeof MonsterSchema>
export type Spell = z.infer<typeof SpellSchema>
export type Condition = z.infer<typeof ConditionSchema>

export function abilityMod(score: number): number {
  return Math.floor((score - 10) / 2)
}
