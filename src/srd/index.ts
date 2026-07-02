import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  ConditionSchema, MonsterSchema, SpellSchema,
  type Condition, type Monster, type Spell,
} from '../schemas/monster.js'

export interface Srd { monsters: Monster[]; spells: Spell[]; conditions: Condition[] }

async function loadArray<T>(dataDir: string, file: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<T[]> {
  const raw = await readFile(join(dataDir, file), 'utf8')
  return z.array(schema).parse(JSON.parse(raw))
}

export async function loadSrd(dataDir: string): Promise<Srd> {
  return {
    monsters: await loadArray(dataDir, 'monsters.json', MonsterSchema),
    spells: await loadArray(dataDir, 'spells.json', SpellSchema),
    conditions: await loadArray(dataDir, 'conditions.json', ConditionSchema),
  }
}

export function mergeMonsters(srd: Monster[], homebrew: Monster[]): Monster[] {
  const shadowed = new Set(homebrew.map((m) => m.slug))
  return [...homebrew, ...srd.filter((m) => !shadowed.has(m.slug))]
}

export function searchByName<T extends { name: string }>(items: T[], q: string, limit = 20): T[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return []
  const starts: T[] = []
  const contains: T[] = []
  for (const i of items) {
    const name = i.name.toLowerCase()
    if (name.startsWith(needle)) starts.push(i)
    else if (name.includes(needle)) contains.push(i)
  }
  return [...starts, ...contains].slice(0, limit)
}
