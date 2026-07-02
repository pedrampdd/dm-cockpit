import { join } from 'node:path'
import { stringify as stringifyYaml } from 'yaml'
import { atomicWriteFile, readTextIfExists, slugify } from '../lib/fsx.js'
import { parseEncountersYaml } from '../schemas/parse.js'
import type { EncounterGen, NpcGen } from '../schemas/generated.js'

async function freeSlug(dir: string, sub: string, base: string, ext: string): Promise<string> {
  let slug = base
  for (let n = 2; (await readTextIfExists(join(dir, sub, `${slug}${ext}`))) !== null; n++) {
    slug = `${base}-${n}`
  }
  return slug
}

export async function saveGeneratedNpc(dir: string, gen: NpcGen): Promise<string> {
  const slug = await freeSlug(dir, 'npcs', slugify(gen.name) || 'npc', '.md')
  const q = (s: string) => JSON.stringify(s) // JSON string is valid YAML double-quoted scalar
  const frontmatter = [
    '---',
    `name: ${q(gen.name)}`,
    `role: ${q(gen.role)}`,
    'status: alive',
    'improvised: true',
    'tags: []',
    '---',
  ].join('\n')
  const body = [
    `Voice: ${gen.voice}`,
    `Wants: ${gen.wants}`,
    gen.knows ? `Knows: ${gen.knows}` : '',
    gen.secret ? `Secret: ${gen.secret}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  await atomicWriteFile(join(dir, 'npcs', `${slug}.md`), `${frontmatter}\n\n${body}\n`)
  return `npcs/${slug}.md`
}

export async function saveGeneratedEncounter(dir: string, adventureSlug: string, gen: EncounterGen): Promise<string> {
  const file = join(dir, 'adventures', adventureSlug, 'encounters.yaml')
  const raw = await readTextIfExists(file)
  const existing = raw === null ? [] : parseEncountersYaml(raw)
  const base = slugify(gen.name) || 'encounter'
  let slug = base
  for (let n = 2; existing.some((e) => e.slug === slug); n++) slug = `${base}-${n}`
  const encounters = [...existing, { slug, name: gen.name, monsters: gen.monsters, notes: gen.notes }]
  await atomicWriteFile(file, stringifyYaml({ encounters }))
  return `adventures/${adventureSlug}/encounters.yaml`
}
