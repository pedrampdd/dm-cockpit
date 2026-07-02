import { readdir } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { readJsonIfExists, readTextIfExists, slugify } from '../lib/fsx.js'
import type { CampaignMeta } from '../schemas/campaign.js'
import type { Encounter, Location, Npc, Thread } from '../schemas/content.js'
import type { Monster } from '../schemas/monster.js'
import {
  parseCampaignYaml, parseEncountersYaml, parseLocationFile,
  parseMonsterYaml, parseNpcFile, parseThreads,
} from '../schemas/parse.js'
import { PartyStateSchema, type PartyState } from '../schemas/state.js'

export interface Problem { file: string; message: string }
export interface Scene { id: string; title: string }
export interface Adventure {
  slug: string
  title: string
  outline: string
  scenes: Scene[]
  encounters: Encounter[]
}
export interface Campaign {
  meta: CampaignMeta
  partyState: PartyState
  npcs: Npc[]
  locations: Location[]
  adventures: Adventure[]
  homebrew: Monster[]
  threads: Thread[]
  problems: Problem[]
}

export function parseScenes(outline: string): Scene[] {
  return outline
    .split('\n')
    .filter((l) => l.startsWith('## '))
    .map((l) => {
      const title = l.slice(3).trim()
      return { id: slugify(title), title }
    })
}

async function listFiles(dir: string, ext: string): Promise<string[]> {
  try {
    return (await readdir(dir)).filter((f) => f.endsWith(ext)).sort()
  } catch {
    return []
  }
}

async function listDirs(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir, { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()
  } catch {
    return []
  }
}

export async function loadCampaign(dir: string): Promise<Campaign> {
  const problems: Problem[] = []
  const attempt = <T>(file: string, fn: () => T): T | null => {
    try {
      return fn()
    } catch (e) {
      problems.push({ file, message: (e as Error).message.slice(0, 300) })
      return null
    }
  }

  let meta: CampaignMeta = { name: '(unnamed)', system: 'dnd5e', party: [] }
  const metaRaw = await readTextIfExists(join(dir, 'campaign.yaml'))
  if (metaRaw === null) problems.push({ file: 'campaign.yaml', message: 'file is missing' })
  else meta = attempt('campaign.yaml', () => parseCampaignYaml(metaRaw)) ?? meta

  const npcs: Npc[] = []
  for (const f of await listFiles(join(dir, 'npcs'), '.md')) {
    const raw = await readTextIfExists(join(dir, 'npcs', f))
    const npc = raw === null ? null : attempt(`npcs/${f}`, () => parseNpcFile(raw, basename(f, '.md')))
    if (npc) npcs.push(npc)
  }

  const locations: Location[] = []
  for (const f of await listFiles(join(dir, 'locations'), '.md')) {
    const raw = await readTextIfExists(join(dir, 'locations', f))
    const loc = raw === null ? null : attempt(`locations/${f}`, () => parseLocationFile(raw, basename(f, '.md')))
    if (loc) locations.push(loc)
  }

  const homebrew: Monster[] = []
  for (const f of await listFiles(join(dir, 'monsters'), '.yaml')) {
    const raw = await readTextIfExists(join(dir, 'monsters', f))
    const m = raw === null ? null : attempt(`monsters/${f}`, () => parseMonsterYaml(raw, basename(f, '.yaml')))
    if (m) homebrew.push(m)
  }

  const adventures: Adventure[] = []
  for (const slug of await listDirs(join(dir, 'adventures'))) {
    const outline = (await readTextIfExists(join(dir, 'adventures', slug, 'outline.md'))) ?? ''
    const encRaw = await readTextIfExists(join(dir, 'adventures', slug, 'encounters.yaml'))
    const encounters = encRaw === null
      ? []
      : attempt(`adventures/${slug}/encounters.yaml`, () => parseEncountersYaml(encRaw)) ?? []
    const title = outline.split('\n').find((l) => l.startsWith('# '))?.slice(2).trim() ?? slug
    adventures.push({ slug, title, outline, scenes: parseScenes(outline), encounters })
  }

  const threadsRaw = await readTextIfExists(join(dir, 'threads.md'))
  const threads = threadsRaw === null ? [] : attempt('threads.md', () => parseThreads(threadsRaw)) ?? []

  let partyState: PartyState = {}
  try {
    const stateRaw = await readJsonIfExists<unknown>(join(dir, 'state', 'party.json'))
    if (stateRaw !== null) partyState = PartyStateSchema.parse(stateRaw)
  } catch (e) {
    problems.push({ file: 'state/party.json', message: (e as Error).message.slice(0, 300) })
  }

  return { meta, partyState, npcs, locations, adventures, homebrew, threads, problems }
}
