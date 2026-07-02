import { z } from 'zod'
import type { Thread } from '../schemas/content.js'
import {
  EncounterGenSchema, ImprovGenSchema, LootGenSchema, NamesGenSchema,
  NpcGenSchema, RecapGenSchema, RulingGenSchema, type RecapGen,
} from '../schemas/generated.js'
import { runClaude, type ClaudeConfig } from './claude.js'

export { buildContext } from './context.js'

export const GenerateRequestSchema = z.object({
  type: z.enum(['npc', 'encounter', 'loot', 'names', 'ruling', 'improv']),
  hint: z.string().max(500).optional(),
  scene: z.string().max(300).optional(),
})
export type GenerateRequest = z.infer<typeof GenerateRequestSchema>

export class GenerateError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GenerateError'
  }
}

const INSTRUCTIONS: Record<GenerateRequest['type'], { task: string; shape: string; schema: z.ZodTypeAny }> = {
  npc: {
    task: 'Invent one NPC the DM can drop into the current scene. Fit the campaign tone and any hint.',
    shape: '{"name": string, "role": string, "voice": string (how to play them at the table), "wants": string, "knows": string (a useful tie to threads or scene), "secret": string}',
    schema: NpcGenSchema,
  },
  encounter: {
    task: 'Design one combat encounter balanced for the party, using ONLY monster refs from AVAILABLE MONSTER REFS.',
    shape: '{"name": string, "monsters": [{"ref": string (slug from the list), "count": int >= 1}], "notes": string (tactics and terrain)}',
    schema: EncounterGenSchema,
  },
  loot: {
    task: 'Propose loot appropriate to the scene and party level. Mostly flavorful, at most one magic item.',
    shape: '{"items": [{"name": string, "desc": string}]}',
    schema: LootGenSchema,
  },
  names: {
    task: 'Give 6 setting-appropriate names for the kind of person or place in the hint.',
    shape: '{"names": [string, string, string, string, string, string]}',
    schema: NamesGenSchema,
  },
  ruling: {
    task: 'Give a fast, fair D&D 5e ruling for the situation in the hint. RAW where clear, table-friendly otherwise.',
    shape: '{"ruling": string, "reference": string (the rule/condition/spell it rests on)}',
    schema: RulingGenSchema,
  },
  improv: {
    task: 'Help the DM with the situation in the hint. Concrete and immediately usable at the table, 120 words max.',
    shape: '{"answer": string (markdown allowed)}',
    schema: ImprovGenSchema,
  },
}

export function stripFences(raw: string): string {
  return raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim()
}

export async function askJson<T>(prompt: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>, cfg: ClaudeConfig): Promise<T> {
  let lastError = ''
  for (let attempt = 0; attempt < 2; attempt++) {
    const p = attempt === 0
      ? prompt
      : `${prompt}\n\nREMINDER: your previous reply was invalid (${lastError}). Reply with ONLY the JSON object.`
    const raw = await runClaude(p, cfg)
    try {
      return schema.parse(JSON.parse(stripFences(raw)))
    } catch (e) {
      lastError = (e as Error).message.slice(0, 200)
    }
  }
  throw new GenerateError(`AI returned invalid JSON after retry: ${lastError}`)
}

export async function generate(
  req: GenerateRequest,
  context: string,
  cfg: ClaudeConfig,
  monsterSlugs?: string[],
): Promise<unknown> {
  const ins = INSTRUCTIONS[req.type]
  const listBlock = req.type === 'encounter' && monsterSlugs?.length
    ? `\n\nAVAILABLE MONSTER REFS: ${monsterSlugs.join(', ')}`
    : ''
  const prompt = [
    'You are the improv co-DM for a live, in-person D&D 5e game. Be fast, flavorful, playable.',
    context + listBlock,
    req.hint ? `DM HINT: ${req.hint}` : '',
    `TASK: ${ins.task}`,
    `Reply with ONLY a JSON object of this shape, no prose, no markdown fences: ${ins.shape}`,
  ]
    .filter(Boolean)
    .join('\n\n')
  return askJson(prompt, ins.schema, cfg)
}

export async function generateRecap(sessionLog: string, threads: Thread[], cfg: ClaudeConfig): Promise<RecapGen> {
  const threadList = threads.map((t, i) => `${i}. [${t.done ? 'x' : ' '}] ${t.text}`).join('\n') || '(none)'
  const prompt = [
    "You are summarizing tonight's D&D session for the DM's campaign journal.",
    `SESSION LOG:\n${sessionLog}`,
    `THREADS (by index):\n${threadList}`,
    'TASK: Write a recap (2-3 short paragraphs, past tense). List the indices of threads this session resolved, and any new threads it opened (short imperative phrases).',
    'Reply with ONLY a JSON object, no prose, no markdown fences: {"recap": string, "completedThreads": [int], "newThreads": [string]}',
  ].join('\n\n')
  return askJson(prompt, RecapGenSchema, cfg)
}
