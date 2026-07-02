import matter from 'gray-matter'
import { parse as parseYaml } from 'yaml'
import { CampaignMetaSchema, type CampaignMeta } from './campaign.js'
import {
  EncountersFileSchema, LocationFrontmatterSchema, NpcFrontmatterSchema, ThreadSchema,
  type Encounter, type Location, type Npc, type Thread,
} from './content.js'
import { MonsterSchema, type Monster } from './monster.js'

export function parseCampaignYaml(raw: string): CampaignMeta {
  return CampaignMetaSchema.parse(parseYaml(raw))
}

export function parseNpcFile(raw: string, slug: string): Npc {
  const { data, content } = matter(raw)
  return { ...NpcFrontmatterSchema.parse(data), slug, body: content.trim() }
}

export function parseLocationFile(raw: string, slug: string): Location {
  const { data, content } = matter(raw)
  return { ...LocationFrontmatterSchema.parse(data), slug, body: content.trim() }
}

export function parseEncountersYaml(raw: string): Encounter[] {
  return EncountersFileSchema.parse(parseYaml(raw)).encounters
}

export function parseMonsterYaml(raw: string, slug: string): Monster {
  return MonsterSchema.parse({ slug, ...(parseYaml(raw) as Record<string, unknown>) })
}

const THREAD_RE = /^- \[( |x)\] (.*?)(?: #([\w-]+))?$/

export function parseThreads(raw: string): Thread[] {
  const threads: Thread[] = []
  for (const line of raw.split('\n')) {
    const m = THREAD_RE.exec(line.trim())
    if (m) threads.push(ThreadSchema.parse({ done: m[1] === 'x', text: m[2].trim(), tag: m[3] }))
  }
  return threads
}

export function serializeThreads(threads: Thread[]): string {
  return threads.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}${t.tag ? ` #${t.tag}` : ''}`).join('\n') + '\n'
}
