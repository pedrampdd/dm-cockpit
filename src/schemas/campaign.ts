import { z } from 'zod'

export const PartyMemberSchema = z.object({
  player: z.string(),
  character: z.string(),
  class: z.string(),
  level: z.number().int().min(1).max(20),
  ac: z.number().int(),
  maxHp: z.number().int().positive(),
  passivePerception: z.number().int(),
})

export const CampaignMetaSchema = z.object({
  name: z.string().min(1),
  system: z.literal('dnd5e'),
  party: z.array(PartyMemberSchema).default([]),
})

export type PartyMember = z.infer<typeof PartyMemberSchema>
export type CampaignMeta = z.infer<typeof CampaignMetaSchema>
