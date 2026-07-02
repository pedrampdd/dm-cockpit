# DM Cockpit Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the DM Cockpit v1 — a local web app (play surface: session view, combat tracker, AI improv, session log) over a plain-file campaign directory, with AI via headless Claude Code and a `dm-prep` skill for authoring.

**Architecture:** Single TypeScript/Node process: Express API + static React UI, reading/writing a campaign directory of markdown/YAML/JSON files validated by zod. AI calls spawn `claude -p --output-format json` as a subprocess. Claude Code (via the `dm-prep` skill) is the authoring interface; the app watches files and live-reloads via SSE.

**Tech Stack:** TypeScript (strict, ESM), Node ≥20, Express 4, zod 3, gray-matter + yaml, chokidar 4, Vitest 3 + Supertest, React 18 + Vite 6 + Tailwind 4, `marked` for markdown rendering.

**Spec:** `docs/superpowers/specs/2026-07-02-dm-cockpit-design.md` (approved 2026-07-02).

## Global Constraints

- Node ≥ 20; `"type": "module"` (ESM); TypeScript `strict: true`, `module`/`moduleResolution` = `NodeNext`.
- **Every relative import in `src/` and `tests/` MUST end in `.js`** (NodeNext ESM requirement), e.g. `import { slugify } from '../lib/fsx.js'`.
- Server binds `127.0.0.1` only. No auth. Default port `7777`.
- All campaign-file and AI-response boundaries validated with zod; all schemas live in `src/schemas/`.
- All writes under `state/` go through `atomicWriteFile` (temp + rename). Malformed campaign files become `problems` entries, never crashes.
- Slugs are kebab-case via `slugify`.
- Read-aloud convention: markdown blockquotes (`>`) inside `outline.md` are read-aloud text.
- Writer rules: the app writes only `state/`, `sessions/`, `npcs/` (improv saves), `adventures/*/encounters.yaml` (improv saves), `threads.md` (toggles + confirmed recap updates).
- Tests never mutate `fixtures/` in place — copy to a temp dir first (`tests/helpers/tempCampaign.ts`).
- Commits: Conventional Commits (`feat:`, `test:`, `chore:`, `docs:`).
- Repo: `/home/pedram/dm-cockpit`. All commands run from repo root unless stated.

## File Structure (final state)

```
dm-cockpit/
├─ package.json  tsconfig.json  vitest.config.ts  .gitignore  README.md
├─ src/
│  ├─ index.ts              # CLI entry (serve | validate), arg parsing
│  ├─ validate.ts           # validate command implementation
│  ├─ lib/fsx.ts            # atomicWriteFile, readJsonIfExists, slugify
│  ├─ schemas/
│  │  ├─ campaign.ts        # campaign.yaml
│  │  ├─ content.ts         # NPC/location frontmatter, encounters.yaml, threads
│  │  ├─ monster.ts         # monster stat block (SRD + homebrew shape)
│  │  ├─ state.ts           # party.json, combat.json
│  │  ├─ generated.ts       # zod schemas for AI JSON responses
│  │  └─ parse.ts           # pure string→object parsers (frontmatter, yaml, threads)
│  ├─ campaign/
│  │  ├─ loader.ts          # loadCampaign(dir) → Campaign incl. problems
│  │  └─ watcher.ts         # chokidar → debounced onChange
│  ├─ session/log.ts        # session file create/append/tail
│  ├─ srd/index.ts          # loadSrd, searchByName, mergeMonsters
│  ├─ combat/engine.ts      # pure combat state functions
│  ├─ combat/store.ts       # combat.json load/save/clear
│  ├─ ai/claude.ts          # headless claude adapter (spawn)
│  ├─ ai/context.ts         # AI context block assembly
│  ├─ ai/generate.ts        # prompt templates + generate() + retry
│  ├─ ai/save.ts            # persist generated npc/encounter
│  └─ http/
│     ├─ ctx.ts             # AppCtx (campaign cache, bus, config)
│     ├─ app.ts             # createApp(ctx)
│     ├─ sse.ts             # /api/events handler
│     └─ routes/{content,combat,session,ai}.ts
├─ scripts/build-srd.mjs    # download + transform 5e-bits SRD → data/srd/
├─ data/srd/{monsters,spells,conditions}.json   # committed build output
├─ fixtures/
│  ├─ test-campaign/        # working fixture campaign (also dev sandbox)
│  ├─ broken-campaign/      # parse-error fixtures
│  ├─ mini-srd/             # tiny SRD dataset for tests
│  └─ fake-claude/          # fake `claude` executables for tests
├─ tests/                   # server tests (Vitest), one file per module
├─ ui/                      # separate Vite package
│  ├─ package.json  vite.config.ts  index.html  tsconfig.json
│  └─ src/
│     ├─ main.tsx  App.tsx  index.css  api.ts  useSse.ts  types.ts
│     ├─ lib/dice.ts  lib/scenes.ts
│     └─ components/ (TopBar, Navigator, Stage, SceneView, NpcCard,
│        LocationCard, CombatTracker, StatBlock, Toolbelt, AiPanel,
│        DicePanel, RulesSearch, SessionPanel)
└─ skill/dm-prep/SKILL.md   # Claude Code prep skill
```

---

### Task 1: Repo scaffold & tooling

**Files:**
- Create: `package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `tests/smoke.test.ts`

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `test`, `srd:build`, `skill:install`; TS/ESM config every later task compiles under.

- [ ] **Step 1: Write configs**

`package.json`:
```json
{
  "name": "dm-cockpit",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "bin": { "dm-cockpit": "dist/index.js" },
  "engines": { "node": ">=20" },
  "scripts": {
    "dev": "tsx src/index.ts serve --campaign fixtures/test-campaign",
    "build": "tsc -p tsconfig.json",
    "test": "vitest run",
    "srd:build": "node scripts/build-srd.mjs",
    "skill:install": "rsync -a --delete skill/dm-prep/ ~/.claude/skills/dm-prep/"
  }
}
```

`tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "NodeNext",
    "moduleResolution": "NodeNext",
    "strict": true,
    "outDir": "dist",
    "rootDir": "src",
    "declaration": false,
    "sourceMap": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

`vitest.config.ts`:
```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 10000 },
})
```

`.gitignore`:
```
node_modules/
dist/
ui/dist/
ui/node_modules/
*.tmp-*
```

- [ ] **Step 2: Install dependencies**

Run:
```bash
cd /home/pedram/dm-cockpit
npm install express zod yaml gray-matter chokidar
npm install -D typescript tsx vitest supertest @types/express @types/node @types/supertest
```
Expected: `package-lock.json` created, no errors.

- [ ] **Step 3: Write smoke test**

`tests/smoke.test.ts`:
```ts
import { describe, it, expect } from 'vitest'

describe('toolchain', () => {
  it('runs TypeScript tests', () => {
    const x: number = 1 + 1
    expect(x).toBe(2)
  })
})
```

- [ ] **Step 4: Run tests**

Run: `npm test`
Expected: 1 passed.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "chore: scaffold TypeScript/ESM project with Vitest"
```

---

### Task 2: Filesystem utilities

**Files:**
- Create: `src/lib/fsx.ts`, `tests/fsx.test.ts`

**Interfaces:**
- Produces:
  - `atomicWriteFile(filePath: string, contents: string): Promise<void>` — mkdir -p parent, write `<path>.tmp-<pid>`, rename over target.
  - `readJsonIfExists<T>(filePath: string): Promise<T | null>` — null when missing; throws on malformed JSON.
  - `readTextIfExists(filePath: string): Promise<string | null>`
  - `slugify(name: string): string` — lowercase, non-alphanumeric runs → `-`, trimmed.

- [ ] **Step 1: Write failing tests**

`tests/fsx.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { atomicWriteFile, readJsonIfExists, slugify } from '../src/lib/fsx.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'fsx-'))

describe('slugify', () => {
  it('kebab-cases names', () => {
    expect(slugify('Serah Veln')).toBe('serah-veln')
    expect(slugify("  Strahd's  Castle! ")).toBe('strahd-s-castle')
  })
})

describe('atomicWriteFile', () => {
  it('writes content, creating parent dirs', async () => {
    const p = join(tmp(), 'state', 'combat.json')
    await atomicWriteFile(p, '{"round":1}')
    expect(await readFile(p, 'utf8')).toBe('{"round":1}')
  })
})

describe('readJsonIfExists', () => {
  it('returns null for missing file, parses existing', async () => {
    const dir = tmp()
    expect(await readJsonIfExists(join(dir, 'nope.json'))).toBeNull()
    await atomicWriteFile(join(dir, 'a.json'), '{"x":1}')
    expect(await readJsonIfExists<{ x: number }>(join(dir, 'a.json'))).toEqual({ x: 1 })
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- fsx`
Expected: FAIL — cannot find `../src/lib/fsx.js`.

- [ ] **Step 3: Implement**

`src/lib/fsx.ts`:
```ts
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

export async function atomicWriteFile(filePath: string, contents: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true })
  const tmp = `${filePath}.tmp-${process.pid}`
  await writeFile(tmp, contents, 'utf8')
  await rename(tmp, filePath)
}

export async function readTextIfExists(filePath: string): Promise<string | null> {
  try {
    return await readFile(filePath, 'utf8')
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw e
  }
}

export async function readJsonIfExists<T>(filePath: string): Promise<T | null> {
  const raw = await readTextIfExists(filePath)
  return raw === null ? null : (JSON.parse(raw) as T)
}

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- fsx`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: atomic file writes, json/text readers, slugify"
```

---

### Task 3: Zod schemas & pure parsers

**Files:**
- Create: `src/schemas/campaign.ts`, `src/schemas/content.ts`, `src/schemas/monster.ts`, `src/schemas/state.ts`, `src/schemas/parse.ts`, `tests/parse.test.ts`

**Interfaces:**
- Consumes: `slugify` (Task 2) — not yet; parsers are pure and take `slug` as a parameter.
- Produces (used by every later task):
  - Types: `CampaignMeta`, `PartyMember`, `Npc`, `Location`, `Encounter`, `Thread`, `Monster`, `Spell`, `Condition`, `PartyState`, `Combatant`, `CombatState`.
  - Parsers: `parseCampaignYaml(raw)`, `parseNpcFile(raw, slug)`, `parseLocationFile(raw, slug)`, `parseEncountersYaml(raw)`, `parseMonsterYaml(raw, slug)`, `parseThreads(raw): Thread[]`, `serializeThreads(threads): string`.
  - `abilityMod(score: number): number` in `monster.ts`.
  - Schemas: `CombatStateSchema`, `PartyStateSchema`, `MonsterSchema`, `SpellSchema`, `ConditionSchema`.

- [ ] **Step 1: Write failing tests**

`tests/parse.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import {
  parseCampaignYaml, parseEncountersYaml, parseMonsterYaml,
  parseNpcFile, parseThreads, serializeThreads,
} from '../src/schemas/parse.js'

describe('parseNpcFile', () => {
  it('parses frontmatter + body with defaults', () => {
    const raw = '---\nname: Mira\nrole: innkeeper\n---\nVoice: warm.'
    const npc = parseNpcFile(raw, 'mira')
    expect(npc).toMatchObject({ slug: 'mira', name: 'Mira', status: 'alive', improvised: false, tags: [] })
    expect(npc.body).toBe('Voice: warm.')
  })
  it('rejects missing name', () => {
    expect(() => parseNpcFile('---\nrole: x\n---\n', 'x')).toThrow()
  })
})

describe('threads', () => {
  it('round-trips checkboxes and tags', () => {
    const raw = '- [ ] Clear the cellar #cellar\n- [x] Find lodging\n'
    const threads = parseThreads(raw)
    expect(threads).toEqual([
      { done: false, text: 'Clear the cellar', tag: 'cellar' },
      { done: true, text: 'Find lodging', tag: undefined },
    ])
    expect(serializeThreads(threads)).toBe(raw)
  })
})

describe('yaml files', () => {
  it('parses encounters.yaml', () => {
    const encs = parseEncountersYaml(
      'encounters:\n  - slug: a\n    name: A\n    monsters:\n      - ref: goblin\n        count: 2\n')
    expect(encs[0].monsters[0]).toEqual({ ref: 'goblin', count: 2 })
  })
  it('rejects count 0', () => {
    expect(() => parseEncountersYaml(
      'encounters:\n  - slug: a\n    name: A\n    monsters:\n      - ref: goblin\n        count: 0\n')).toThrow()
  })
  it('parses campaign.yaml and monster yaml', () => {
    expect(parseCampaignYaml('name: T\nsystem: dnd5e\nparty: []\n').name).toBe('T')
    const m = parseMonsterYaml(
      'name: Rat\nsize: Small\ntype: beast\nac: 11\nhp: 5\nspeed: 20 ft.\n' +
      'abilities: {str: 5, dex: 12, con: 10, int: 2, wis: 10, cha: 4}\ncr: "0"\n', 'rat')
    expect(m.slug).toBe('rat')
    expect(m.actions).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- parse`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement schemas**

`src/schemas/campaign.ts`:
```ts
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
```

`src/schemas/content.ts`:
```ts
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
```

`src/schemas/monster.ts`:
```ts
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
```

`src/schemas/state.ts`:
```ts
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
```

`src/schemas/parse.ts`:
```ts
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
```

- [ ] **Step 4: Run tests**

Run: `npm test -- parse`
Expected: PASS (7 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: zod schemas and parsers for all campaign file formats"
```

---

### Task 4: Fixture campaigns & campaign loader

**Files:**
- Create: `fixtures/test-campaign/**` (8 files below), `fixtures/broken-campaign/**` (3 files), `src/campaign/loader.ts`, `tests/loader.test.ts`, `tests/helpers/tempCampaign.ts`

**Interfaces:**
- Consumes: all parsers from Task 3; `readTextIfExists`, `readJsonIfExists`, `slugify` from Task 2.
- Produces:
  - `interface Problem { file: string; message: string }`
  - `interface Scene { id: string; title: string }`
  - `interface Adventure { slug: string; title: string; outline: string; scenes: Scene[]; encounters: Encounter[] }`
  - `interface Campaign { meta: CampaignMeta; partyState: PartyState; npcs: Npc[]; locations: Location[]; adventures: Adventure[]; homebrew: Monster[]; threads: Thread[]; problems: Problem[] }`
  - `loadCampaign(dir: string): Promise<Campaign>` — never throws on bad content files; collects `problems`.
  - `parseScenes(outline: string): Scene[]` — one entry per `## ` heading, `id = slugify(title)`.
  - Test helper `tempCampaign(fixture?: string): string` — copies a fixture campaign to a fresh temp dir.

- [ ] **Step 1: Create the fixture campaign**

`fixtures/test-campaign/campaign.yaml`:
```yaml
name: Test Campaign
system: dnd5e
party:
  - player: Sam
    character: Brynn
    class: Fighter
    level: 3
    ac: 17
    maxHp: 28
    passivePerception: 12
  - player: Alex
    character: Tam
    class: Wizard
    level: 3
    ac: 12
    maxHp: 17
    passivePerception: 13
```

`fixtures/test-campaign/npcs/mira-tavernkeep.md`:
```markdown
---
name: Mira Tavernkeep
role: innkeeper
location: rusty-flagon
status: alive
tags: [thread:cellar-noises]
---
Voice: warm, loud. Wants the noises in her cellar gone. Pays 25gp if pressed.
```

`fixtures/test-campaign/locations/rusty-flagon.md`:
```markdown
---
name: The Rusty Flagon
region: Millbrook
---
A low-beamed inn. Trapdoor to the cellar behind the bar.
```

`fixtures/test-campaign/adventures/goblin-cellar/outline.md`:
```markdown
# The Goblin Cellar

## Scene 1: The Job

> The innkeeper leans close. "Something scratches under my floor at night. Clear it out, and dinner's free for a month."

DM: Mira pays 25gp if pressed. The trapdoor is locked; the key hangs behind the bar.

## Scene 2: The Cellar

> Cold air. Broken casks. Two pairs of yellow eyes blink from behind the shelves.

DM: Goblins tunneled in from an old smuggler passage. Run encounter: cellar-goblins.
```

`fixtures/test-campaign/adventures/goblin-cellar/encounters.yaml`:
```yaml
encounters:
  - slug: cellar-goblins
    name: Cellar Goblins
    scene: scene-2-the-cellar
    monsters:
      - ref: goblin
        count: 2
    notes: Goblins fight from behind crates (half cover).
```

`fixtures/test-campaign/monsters/cellar-rat.yaml`:
```yaml
name: Cellar Rat
size: Small
type: beast
ac: 11
hp: 5
speed: 20 ft.
abilities: { str: 5, dex: 12, con: 10, int: 2, wis: 10, cha: 4 }
cr: "0"
actions:
  - name: Bite
    desc: "Melee: +3 to hit, 1 piercing damage."
```

`fixtures/test-campaign/threads.md`:
```markdown
- [ ] Clear Mira's cellar #cellar-noises
- [x] Find lodging in Millbrook
```

`fixtures/test-campaign/state/party.json`:
```json
{
  "Brynn": { "hp": 28, "conditions": [] },
  "Tam": { "hp": 12, "conditions": ["poisoned"] }
}
```

- [ ] **Step 2: Create the broken fixture**

`fixtures/broken-campaign/campaign.yaml`:
```yaml
name: Broken Campaign
system: dnd5e
party: []
```

`fixtures/broken-campaign/npcs/broken.md` (missing required `name`):
```markdown
---
role: mystery
---
Who am I?
```

`fixtures/broken-campaign/adventures/bad/encounters.yaml` (invalid `count`):
```yaml
encounters:
  - slug: bad-fight
    name: Bad Fight
    monsters:
      - ref: goblin
        count: 0
```

- [ ] **Step 3: Write failing tests**

`tests/helpers/tempCampaign.ts`:
```ts
import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function tempCampaign(fixture = 'fixtures/test-campaign'): string {
  const dir = mkdtempSync(join(tmpdir(), 'campaign-'))
  cpSync(fixture, dir, { recursive: true })
  return dir
}
```

`tests/loader.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { loadCampaign } from '../src/campaign/loader.js'

describe('loadCampaign', () => {
  it('loads the fixture campaign without problems', async () => {
    const c = await loadCampaign('fixtures/test-campaign')
    expect(c.problems).toEqual([])
    expect(c.meta.name).toBe('Test Campaign')
    expect(c.npcs.map((n) => n.slug)).toEqual(['mira-tavernkeep'])
    expect(c.locations.map((l) => l.slug)).toEqual(['rusty-flagon'])
    expect(c.adventures[0].title).toBe('The Goblin Cellar')
    expect(c.adventures[0].scenes.map((s) => s.id)).toEqual(['scene-1-the-job', 'scene-2-the-cellar'])
    expect(c.adventures[0].encounters[0].slug).toBe('cellar-goblins')
    expect(c.homebrew[0].slug).toBe('cellar-rat')
    expect(c.threads).toHaveLength(2)
    expect(c.partyState['Tam'].hp).toBe(12)
  })

  it('collects problems from broken files and keeps going', async () => {
    const c = await loadCampaign('fixtures/broken-campaign')
    expect(c.meta.name).toBe('Broken Campaign')
    expect(c.problems.map((p) => p.file).sort()).toEqual([
      'adventures/bad/encounters.yaml',
      'npcs/broken.md',
    ])
  })

  it('reports a missing campaign.yaml as a problem, not a crash', async () => {
    const c = await loadCampaign('fixtures')
    expect(c.problems.some((p) => p.file === 'campaign.yaml')).toBe(true)
  })
})
```

- [ ] **Step 4: Run to verify failure**

Run: `npm test -- loader`
Expected: FAIL — module not found.

- [ ] **Step 5: Implement the loader**

`src/campaign/loader.ts`:
```ts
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
```

- [ ] **Step 6: Run tests**

Run: `npm test -- loader`
Expected: PASS (3 tests).

- [ ] **Step 7: Commit**

```bash
git add -A && git commit -m "feat: campaign loader with per-file problem collection + fixture campaigns"
```

---

### Task 5: Session log manager

**Files:**
- Create: `src/session/log.ts`, `tests/sessionLog.test.ts`

**Interfaces:**
- Consumes: `readTextIfExists` (Task 2).
- Produces:
  - `sessionFilePath(dir: string, now?: Date): string` → `<dir>/sessions/YYYY-MM-DD.md`
  - `startSession(dir: string, now?: Date): Promise<{ file: string; created: boolean }>` — idempotent; on create writes heading + logs "Session started".
  - `appendLog(dir: string, text: string, now?: Date): Promise<void>` — appends `- HH:MM <text>`, creates file/dir if needed.
  - `readToday(dir: string, now?: Date): Promise<string>` — whole file or `''`.
  - `readLogTail(dir: string, n?: number, now?: Date): Promise<string[]>` — last n `- ` lines (default 15).
  - `appendRecap(dir: string, recap: string, now?: Date): Promise<void>` — appends `## Recap` section.

- [ ] **Step 1: Write failing tests**

`tests/sessionLog.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { appendLog, appendRecap, readLogTail, readToday, startSession } from '../src/session/log.js'

const tmp = () => mkdtempSync(join(tmpdir(), 'sess-'))
const at1904 = new Date(2026, 6, 2, 19, 4)
const at1933 = new Date(2026, 6, 2, 19, 33)

describe('session log', () => {
  it('creates the file once and appends timestamped lines', async () => {
    const dir = tmp()
    expect((await startSession(dir, at1904)).created).toBe(true)
    expect((await startSession(dir, at1904)).created).toBe(false)
    await appendLog(dir, 'Combat started: Cellar Goblins', at1933)
    const raw = await readToday(dir, at1904)
    expect(raw).toContain('# Session — 2026-07-02')
    expect(raw).toContain('- 19:04 Session started')
    expect(raw).toContain('- 19:33 Combat started: Cellar Goblins')
  })

  it('reads the last N log lines', async () => {
    const dir = tmp()
    for (let i = 1; i <= 20; i++) await appendLog(dir, `event ${i}`, at1904)
    const tail = await readLogTail(dir, 15, at1904)
    expect(tail).toHaveLength(15)
    expect(tail[14]).toBe('- 19:04 event 20')
  })

  it('appends a recap section', async () => {
    const dir = tmp()
    await startSession(dir, at1904)
    await appendRecap(dir, 'The party cleared the cellar.', at1904)
    expect(await readToday(dir, at1904)).toContain('## Recap\n\nThe party cleared the cellar.')
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- sessionLog`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

`src/session/log.ts`:
```ts
import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readTextIfExists } from '../lib/fsx.js'

const pad = (n: number) => String(n).padStart(2, '0')

function dateStamp(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function sessionFilePath(dir: string, now: Date = new Date()): string {
  return join(dir, 'sessions', `${dateStamp(now)}.md`)
}

export async function startSession(dir: string, now: Date = new Date()): Promise<{ file: string; created: boolean }> {
  const file = sessionFilePath(dir, now)
  if ((await readTextIfExists(file)) !== null) return { file, created: false }
  await mkdir(join(dir, 'sessions'), { recursive: true })
  await appendFile(file, `# Session — ${dateStamp(now)}\n\n`, 'utf8')
  await appendLog(dir, 'Session started', now)
  return { file, created: true }
}

export async function appendLog(dir: string, text: string, now: Date = new Date()): Promise<void> {
  await mkdir(join(dir, 'sessions'), { recursive: true })
  await appendFile(sessionFilePath(dir, now), `- ${pad(now.getHours())}:${pad(now.getMinutes())} ${text}\n`, 'utf8')
}

export async function readToday(dir: string, now: Date = new Date()): Promise<string> {
  return (await readTextIfExists(sessionFilePath(dir, now))) ?? ''
}

export async function readLogTail(dir: string, n = 15, now: Date = new Date()): Promise<string[]> {
  return (await readToday(dir, now)).split('\n').filter((l) => l.startsWith('- ')).slice(-n)
}

export async function appendRecap(dir: string, recap: string, now: Date = new Date()): Promise<void> {
  await appendFile(sessionFilePath(dir, now), `\n## Recap\n\n${recap}\n`, 'utf8')
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- sessionLog`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: session log create/append/tail/recap"
```

---

### Task 6: SRD dataset — build script, mini fixture, search module

**Files:**
- Create: `scripts/build-srd.mjs`, `src/srd/index.ts`, `fixtures/mini-srd/monsters.json`, `fixtures/mini-srd/spells.json`, `fixtures/mini-srd/conditions.json`, `tests/srd.test.ts`
- Create (generated, committed): `data/srd/monsters.json`, `data/srd/spells.json`, `data/srd/conditions.json`

**Interfaces:**
- Consumes: `MonsterSchema`/`SpellSchema`/`ConditionSchema` (Task 3).
- Produces:
  - `interface Srd { monsters: Monster[]; spells: Spell[]; conditions: Condition[] }`
  - `loadSrd(dataDir: string): Promise<Srd>` — zod-validates the JSON files.
  - `mergeMonsters(srd: Monster[], homebrew: Monster[]): Monster[]` — homebrew shadows SRD by slug, homebrew listed first.
  - `searchByName<T extends {name: string}>(items: T[], q: string, limit?: number): T[]` — case-insensitive; startsWith matches rank before contains; empty query → `[]`.

- [ ] **Step 1: Create the mini SRD fixture (used by all tests)**

`fixtures/mini-srd/monsters.json`:
```json
[
 {
  "slug": "goblin", "name": "Goblin", "size": "Small", "type": "humanoid",
  "alignment": "neutral evil", "ac": 15, "acNote": "leather armor, shield",
  "hp": 7, "hitDice": "2d6", "speed": "30 ft.",
  "abilities": { "str": 8, "dex": 14, "con": 10, "int": 10, "wis": 8, "cha": 8 },
  "skills": "Stealth +6", "senses": "darkvision 60 ft., passive Perception 9",
  "languages": "Common, Goblin", "cr": "1/4",
  "traits": [{ "name": "Nimble Escape", "desc": "The goblin can take the Disengage or Hide action as a bonus action on each of its turns." }],
  "actions": [{ "name": "Scimitar", "desc": "Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage." }],
  "reactions": [], "legendaryActions": []
 },
 {
  "slug": "shadow", "name": "Shadow", "size": "Medium", "type": "undead",
  "alignment": "chaotic evil", "ac": 12, "hp": 16, "hitDice": "3d8+3", "speed": "40 ft.",
  "abilities": { "str": 6, "dex": 14, "con": 13, "int": 6, "wis": 10, "cha": 8 },
  "vulnerabilities": "radiant", "resistances": "acid, cold, fire, lightning, thunder",
  "immunities": "necrotic, poison", "senses": "darkvision 60 ft., passive Perception 10",
  "cr": "1/2",
  "traits": [{ "name": "Shadow Stealth", "desc": "While in dim light or darkness, the shadow can take the Hide action as a bonus action." }],
  "actions": [{ "name": "Strength Drain", "desc": "Melee Weapon Attack: +4 to hit. Hit: 9 (2d6 + 2) necrotic damage, and the target's Strength score is reduced by 1d4." }],
  "reactions": [], "legendaryActions": []
 }
]
```

`fixtures/mini-srd/spells.json`:
```json
[
 {
  "slug": "fire-bolt", "name": "Fire Bolt", "level": 0, "school": "Evocation",
  "castingTime": "1 action", "range": "120 feet", "components": "V, S",
  "duration": "Instantaneous",
  "desc": "You hurl a mote of fire at a creature or object within range. Make a ranged spell attack. On a hit, the target takes 1d10 fire damage."
 }
]
```

`fixtures/mini-srd/conditions.json`:
```json
[
 { "slug": "restrained", "name": "Restrained",
   "desc": "A restrained creature's speed becomes 0. Attack rolls against the creature have advantage, and the creature's attack rolls have disadvantage. The creature has disadvantage on Dexterity saving throws." },
 { "slug": "grappled", "name": "Grappled",
   "desc": "A grappled creature's speed becomes 0, and it can't benefit from any bonus to its speed. The condition ends if the grappler is incapacitated." }
]
```

- [ ] **Step 2: Write failing tests**

`tests/srd.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { loadSrd, mergeMonsters, searchByName } from '../src/srd/index.js'
import type { Monster } from '../src/schemas/monster.js'

describe('srd', () => {
  it('loads and validates the mini dataset', async () => {
    const srd = await loadSrd('fixtures/mini-srd')
    expect(srd.monsters.map((m) => m.slug)).toEqual(['goblin', 'shadow'])
    expect(srd.spells[0].slug).toBe('fire-bolt')
    expect(srd.conditions).toHaveLength(2)
  })

  it('homebrew shadows SRD monsters by slug', async () => {
    const srd = await loadSrd('fixtures/mini-srd')
    const homebrew = [{ ...srd.monsters[0], name: 'House Goblin' }] as Monster[]
    const merged = mergeMonsters(srd.monsters, homebrew)
    expect(merged.filter((m) => m.slug === 'goblin')).toHaveLength(1)
    expect(merged.find((m) => m.slug === 'goblin')?.name).toBe('House Goblin')
  })

  it('search ranks startsWith before contains, empty query returns nothing', async () => {
    const items = [{ name: 'Shadow' }, { name: 'Goblin' }, { name: 'Shadow Demon' }, { name: 'Marsh Shadow' }]
    expect(searchByName(items, 'shad').map((i) => i.name)).toEqual(['Shadow', 'Shadow Demon', 'Marsh Shadow'])
    expect(searchByName(items, '')).toEqual([])
  })
})
```

- [ ] **Step 3: Run to verify failure**

Run: `npm test -- srd`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the module**

`src/srd/index.ts`:
```ts
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  ConditionSchema, MonsterSchema, SpellSchema,
  type Condition, type Monster, type Spell,
} from '../schemas/monster.js'

export interface Srd { monsters: Monster[]; spells: Spell[]; conditions: Condition[] }

async function loadArray<T>(dataDir: string, file: string, schema: z.ZodType<T>): Promise<T[]> {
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
```

- [ ] **Step 5: Run tests**

Run: `npm test -- srd`
Expected: PASS (3 tests).

- [ ] **Step 6: Write the real dataset build script**

`scripts/build-srd.mjs`:
```js
// Downloads the 5e SRD (2014) dataset from the 5e-bits/5e-database project
// (CC-BY-4.0 / SRD 5.1) and transforms it into dm-cockpit's compact schema.
// Run: npm run srd:build   (network required; output is committed to data/srd/)
import { mkdir, writeFile } from 'node:fs/promises'

const BASE = 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014'
const CR_FRACTIONS = { 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' }

async function fetchJson(name) {
  const res = await fetch(`${BASE}/${name}`)
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  return res.json()
}

const named = (xs) => (xs ?? []).map((a) => ({ name: a.name, desc: a.desc ?? '' }))
const joinList = (xs) => (xs && xs.length ? xs.join(', ') : undefined)

function transformMonster(m) {
  const acEntry = Array.isArray(m.armor_class) ? m.armor_class[0] : { value: m.armor_class }
  const profs = m.proficiencies ?? []
  const saves = profs
    .filter((p) => p.proficiency.name.startsWith('Saving Throw'))
    .map((p) => `${p.proficiency.name.replace('Saving Throw: ', '')} +${p.value}`)
  const skills = profs
    .filter((p) => p.proficiency.name.startsWith('Skill'))
    .map((p) => `${p.proficiency.name.replace('Skill: ', '')} +${p.value}`)
  const senses = m.senses
    ? Object.entries(m.senses).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')
    : undefined
  return {
    slug: m.index,
    name: m.name,
    size: m.size,
    type: m.type,
    alignment: m.alignment || undefined,
    ac: acEntry?.value ?? 10,
    acNote: acEntry?.type || undefined,
    hp: m.hit_points,
    hitDice: m.hit_points_roll || undefined,
    speed: Object.entries(m.speed ?? {})
      .map(([k, v]) => (k === 'walk' ? String(v) : `${k} ${v}`))
      .join(', '),
    abilities: {
      str: m.strength, dex: m.dexterity, con: m.constitution,
      int: m.intelligence, wis: m.wisdom, cha: m.charisma,
    },
    saves: joinList(saves),
    skills: joinList(skills),
    vulnerabilities: joinList(m.damage_vulnerabilities),
    resistances: joinList(m.damage_resistances),
    immunities: joinList(m.damage_immunities),
    conditionImmunities: joinList((m.condition_immunities ?? []).map((c) => c.name)),
    senses,
    languages: m.languages || undefined,
    cr: CR_FRACTIONS[m.challenge_rating] ?? String(m.challenge_rating),
    traits: named(m.special_abilities),
    actions: named(m.actions),
    reactions: named(m.reactions),
    legendaryActions: named(m.legendary_actions),
  }
}

function transformSpell(s) {
  return {
    slug: s.index, name: s.name, level: s.level, school: s.school?.name ?? '',
    castingTime: s.casting_time, range: s.range,
    components: (s.components ?? []).join(', '),
    duration: s.duration, desc: (s.desc ?? []).join('\n\n'),
  }
}

const transformCondition = (c) => ({ slug: c.index, name: c.name, desc: (c.desc ?? []).join('\n') })

const [monsters, spells, conditions] = await Promise.all([
  fetchJson('5e-SRD-Monsters.json'),
  fetchJson('5e-SRD-Spells.json'),
  fetchJson('5e-SRD-Conditions.json'),
])
await mkdir('data/srd', { recursive: true })
await writeFile('data/srd/monsters.json', JSON.stringify(monsters.map(transformMonster)))
await writeFile('data/srd/spells.json', JSON.stringify(spells.map(transformSpell)))
await writeFile('data/srd/conditions.json', JSON.stringify(conditions.map(transformCondition)))
console.log(`monsters: ${monsters.length}, spells: ${spells.length}, conditions: ${conditions.length}`)
```

- [ ] **Step 7: Build and validate the real dataset**

Run:
```bash
npm run srd:build
npx tsx -e "import('./src/srd/index.js').then(async (m) => { const s = await m.loadSrd('data/srd'); console.log(s.monsters.length, s.spells.length, s.conditions.length) })"
```
Expected: build prints roughly `monsters: 334, spells: 319, conditions: 15`; the loader line prints the same counts (zod validation passed). If any monster fails validation, adjust `transformMonster` for that field (the failure message names the array index and field) — do NOT loosen the schema.

- [ ] **Step 8: Commit**

```bash
git add -A && git commit -m "feat: SRD 5.1 dataset build + search/merge module"
```

---

### Task 7: Combat engine & store

**Files:**
- Create: `src/combat/engine.ts`, `src/combat/store.ts`, `tests/combat.test.ts`

**Interfaces:**
- Consumes: `Combatant`, `CombatState`, `CombatStateSchema` (Task 3); `slugify`, `atomicWriteFile`, `readJsonIfExists` (Task 2).
- Produces (pure functions — every mutation returns a NEW state):
  - `type NewCombatant = Omit<Combatant, 'id'>`
  - `createCombat(encounterName: string, entrants: NewCombatant[]): CombatState` — sorts by initiative desc, assigns unique kebab ids (`goblin-1`→`goblin`, `goblin-2`, …), round 1, turnIndex 0.
  - `withDamage(s, id, n)` / `withHeal(s, id, n)` — clamped to `[0, maxHp]`.
  - `withCondition(s, id, cond)` / `withoutCondition(s, id, cond)` — no duplicates.
  - `withInitiative(s, id, value)` — re-sorts; active combatant stays active.
  - `nextTurn(s)` — advances, skips combatants at 0 hp (unless all are down), wraps to `round + 1`.
  - `addCombatant(s, e)` / `removeCombatant(s, id)` — keep active combatant stable, clamp turnIndex.
  - `summarize(s): string` — one-line end-of-combat summary.
  - Store: `saveCombat(dir, state)`, `loadCombat(dir): Promise<CombatState | null>`, `clearCombat(dir)` — all against `<dir>/state/combat.json`, atomic write, zod-validated load. Plus `savePartyState(dir, state: PartyState)` — atomic write of `<dir>/state/party.json` (used by combat-end to sync PC hp/conditions back).

- [ ] **Step 1: Write failing tests**

`tests/combat.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  addCombatant, createCombat, nextTurn, removeCombatant, summarize,
  withCondition, withDamage, withHeal, withInitiative, withoutCondition,
  type NewCombatant,
} from '../src/combat/engine.js'
import { clearCombat, loadCombat, saveCombat } from '../src/combat/store.js'

const nc = (name: string, initiative: number, hp = 10, side: 'pc' | 'foe' = 'foe'): NewCombatant =>
  ({ name, side, initiative, hp, maxHp: hp, ac: 12, conditions: [] })

describe('createCombat', () => {
  it('sorts by initiative desc and assigns unique ids', () => {
    const s = createCombat('Test', [nc('Goblin', 5), nc('Brynn', 15, 28, 'pc'), nc('Goblin', 12)])
    expect(s.combatants.map((c) => c.id)).toEqual(['brynn', 'goblin', 'goblin-2'])
    expect(s.round).toBe(1)
    expect(s.turnIndex).toBe(0)
  })
})

describe('hp and conditions', () => {
  const s = createCombat('Test', [nc('Goblin', 10, 7)])
  it('clamps damage at 0 and heal at maxHp', () => {
    expect(withDamage(s, 'goblin', 99).combatants[0].hp).toBe(0)
    expect(withHeal(withDamage(s, 'goblin', 5), 'goblin', 99).combatants[0].hp).toBe(7)
  })
  it('adds conditions without duplicates and removes them', () => {
    const c1 = withCondition(withCondition(s, 'goblin', 'restrained'), 'goblin', 'restrained')
    expect(c1.combatants[0].conditions).toEqual(['restrained'])
    expect(withoutCondition(c1, 'goblin', 'restrained').combatants[0].conditions).toEqual([])
  })
})

describe('turns', () => {
  it('advances, skips the dead, wraps into a new round', () => {
    let s = createCombat('Test', [nc('A', 20), nc('B', 15), nc('C', 10)])
    s = withDamage(s, 'b', 99)
    s = nextTurn(s) // skips b (dead) -> c
    expect(s.combatants[s.turnIndex].id).toBe('c')
    s = nextTurn(s) // wraps -> a, round 2
    expect(s.combatants[s.turnIndex].id).toBe('a')
    expect(s.round).toBe(2)
  })
  it('re-sorting via initiative keeps the active combatant active', () => {
    let s = createCombat('Test', [nc('A', 20), nc('B', 15)])
    s = nextTurn(s) // active: b
    s = withInitiative(s, 'b', 30) // b moves to slot 0
    expect(s.combatants[s.turnIndex].id).toBe('b')
  })
  it('add/remove keep the active combatant and clamp the index', () => {
    let s = createCombat('Test', [nc('A', 20), nc('B', 15)])
    s = nextTurn(s) // active: b
    s = addCombatant(s, nc('C', 25))
    expect(s.combatants[s.turnIndex].id).toBe('b')
    s = removeCombatant(s, 'b')
    expect(s.turnIndex).toBe(0)
  })
})

describe('summarize', () => {
  it('names the down and the standing', () => {
    const s = withDamage(createCombat('Cellar Goblins', [nc('Goblin', 10, 7), nc('Brynn', 15, 28, 'pc')]), 'goblin', 7)
    expect(summarize(s)).toBe('Combat ended (Cellar Goblins, round 1). Down: Goblin. Standing: Brynn 28/28.')
  })
})

describe('store', () => {
  it('round-trips and clears combat.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'combat-'))
    const s = createCombat('Test', [nc('Goblin', 10)])
    await saveCombat(dir, s)
    expect(await loadCombat(dir)).toEqual(s)
    await clearCombat(dir)
    expect(await loadCombat(dir)).toBeNull()
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- combat`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement engine and store**

`src/combat/engine.ts`:
```ts
import { slugify } from '../lib/fsx.js'
import type { Combatant, CombatState } from '../schemas/state.js'

export type NewCombatant = Omit<Combatant, 'id'>

function assignId(existing: Combatant[], name: string): string {
  const base = slugify(name) || 'combatant'
  let id = base
  for (let n = 2; existing.some((c) => c.id === id); n++) id = `${base}-${n}`
  return id
}

export function createCombat(encounterName: string, entrants: NewCombatant[]): CombatState {
  const combatants: Combatant[] = []
  for (const e of [...entrants].sort((a, b) => b.initiative - a.initiative)) {
    combatants.push({ ...e, id: assignId(combatants, e.name) })
  }
  return { encounterName, round: 1, turnIndex: 0, combatants }
}

function mapCombatant(s: CombatState, id: string, fn: (c: Combatant) => Combatant): CombatState {
  return { ...s, combatants: s.combatants.map((c) => (c.id === id ? fn(c) : c)) }
}

export const withDamage = (s: CombatState, id: string, n: number): CombatState =>
  mapCombatant(s, id, (c) => ({ ...c, hp: Math.max(0, c.hp - n) }))

export const withHeal = (s: CombatState, id: string, n: number): CombatState =>
  mapCombatant(s, id, (c) => ({ ...c, hp: Math.min(c.maxHp, c.hp + n) }))

export const withCondition = (s: CombatState, id: string, cond: string): CombatState =>
  mapCombatant(s, id, (c) => (c.conditions.includes(cond) ? c : { ...c, conditions: [...c.conditions, cond] }))

export const withoutCondition = (s: CombatState, id: string, cond: string): CombatState =>
  mapCombatant(s, id, (c) => ({ ...c, conditions: c.conditions.filter((x) => x !== cond) }))

function reindex(s: CombatState, combatants: Combatant[], activeId: string | undefined): CombatState {
  const idx = combatants.findIndex((c) => c.id === activeId)
  return { ...s, combatants, turnIndex: idx >= 0 ? idx : 0 }
}

export function withInitiative(s: CombatState, id: string, value: number): CombatState {
  const activeId = s.combatants[s.turnIndex]?.id
  const combatants = s.combatants
    .map((c) => (c.id === id ? { ...c, initiative: value } : c))
    .sort((a, b) => b.initiative - a.initiative)
  return reindex(s, combatants, activeId)
}

export function nextTurn(s: CombatState): CombatState {
  if (s.combatants.length === 0) return s
  let { round, turnIndex } = s
  for (let i = 0; i < s.combatants.length; i++) {
    turnIndex += 1
    if (turnIndex >= s.combatants.length) {
      turnIndex = 0
      round += 1
    }
    if (s.combatants[turnIndex].hp > 0) break
  }
  return { ...s, round, turnIndex }
}

export function addCombatant(s: CombatState, e: NewCombatant): CombatState {
  const activeId = s.combatants[s.turnIndex]?.id
  const combatants = [...s.combatants, { ...e, id: assignId(s.combatants, e.name) }]
    .sort((a, b) => b.initiative - a.initiative)
  return reindex(s, combatants, activeId)
}

export function removeCombatant(s: CombatState, id: string): CombatState {
  const activeId = s.combatants[s.turnIndex]?.id
  return reindex(s, s.combatants.filter((c) => c.id !== id), activeId)
}

export function summarize(s: CombatState): string {
  const down = s.combatants.filter((c) => c.hp <= 0).map((c) => c.name)
  const standing = s.combatants.filter((c) => c.hp > 0).map((c) => `${c.name} ${c.hp}/${c.maxHp}`)
  return `Combat ended (${s.encounterName}, round ${s.round}). ` +
    `Down: ${down.join(', ') || 'none'}. Standing: ${standing.join(', ') || 'none'}.`
}
```

`src/combat/store.ts`:
```ts
import { rm } from 'node:fs/promises'
import { join } from 'node:path'
import { atomicWriteFile, readJsonIfExists } from '../lib/fsx.js'
import { CombatStateSchema, type CombatState } from '../schemas/state.js'

const combatFile = (dir: string) => join(dir, 'state', 'combat.json')

export async function saveCombat(dir: string, state: CombatState): Promise<void> {
  await atomicWriteFile(combatFile(dir), JSON.stringify(state, null, 2))
}

export async function loadCombat(dir: string): Promise<CombatState | null> {
  const raw = await readJsonIfExists<unknown>(combatFile(dir))
  return raw === null ? null : CombatStateSchema.parse(raw)
}

export async function clearCombat(dir: string): Promise<void> {
  await rm(combatFile(dir), { force: true })
}

export async function savePartyState(dir: string, state: PartyState): Promise<void> {
  await atomicWriteFile(join(dir, 'state', 'party.json'), JSON.stringify(state, null, 2))
}
```
(also import `PartyStateSchema`'s sibling type: `import { CombatStateSchema, type CombatState, type PartyState } from '../schemas/state.js'`)

Add one store test case to `tests/combat.test.ts`'s `describe('store')`:
```ts
  it('savePartyState writes state/party.json', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'combat-'))
    await savePartyState(dir, { Brynn: { hp: 18, conditions: ['poisoned'] } })
    const raw = JSON.parse(await readFile(join(dir, 'state', 'party.json'), 'utf8'))
    expect(raw.Brynn.hp).toBe(18)
  })
```
(add `import { readFile } from 'node:fs/promises'` and `savePartyState` to the test imports)

- [ ] **Step 4: Run tests**

Run: `npm test -- combat`
Expected: PASS (9 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: pure combat engine + persistent combat store"
```

---

### Task 8: Headless Claude adapter & fake binaries

**Files:**
- Create: `src/ai/claude.ts`, `fixtures/fake-claude/claude-ok`, `fixtures/fake-claude/claude-bad`, `fixtures/fake-claude/claude-slow`, `fixtures/fake-claude/claude-flaky`, `tests/claude.test.ts`

**Interfaces:**
- Produces:
  - `interface ClaudeConfig { binary: string; model: string; timeoutMs: number }`
  - `class ClaudeError extends Error { kind: 'spawn' | 'timeout' | 'exit' | 'parse' }`
  - `runClaude(prompt: string, cfg: ClaudeConfig): Promise<string>` — spawns `<binary> -p --output-format json --model <model>`, prompt via stdin, returns the envelope's `result` string.
  - `checkClaude(binary: string): Promise<{ ok: boolean; version: string | null }>` — `<binary> --version`.
- Real-world note: `claude -p --output-format json` prints ONE JSON object to stdout with a string field `result` (plus metadata); `is_error: true` signals failure. The adapter is the ONLY place that knows this.

- [ ] **Step 1: Create fake claude executables (plain-CJS node scripts, no extension)**

`fixtures/fake-claude/claude-ok`:
```js
#!/usr/bin/env node
// Echo-style fake: returns FAKE_RESULT env (or a default) inside a claude JSON envelope.
let stdin = ''
process.stdin.on('data', (c) => (stdin += c))
process.stdin.on('end', () => {
  const result = process.env.FAKE_RESULT ?? JSON.stringify({ names: ['Ana', 'Boro', 'Cela'] })
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result }))
})
```

`fixtures/fake-claude/claude-bad`:
```js
#!/usr/bin/env node
process.stdin.on('data', () => {})
process.stdin.on('end', () => process.stdout.write('this is not json'))
```

`fixtures/fake-claude/claude-slow`:
```js
#!/usr/bin/env node
process.stdin.on('data', () => {})
process.stdin.on('end', () => {
  setTimeout(() => {
    process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result: 'late' }))
  }, 1500)
})
```

`fixtures/fake-claude/claude-flaky`:
```js
#!/usr/bin/env node
// First call (no marker file): invalid inner payload. Later calls: FAKE_RESULT.
const { existsSync, writeFileSync } = require('node:fs')
const marker = process.env.FAKE_MARKER
process.stdin.on('data', () => {})
process.stdin.on('end', () => {
  let result
  if (marker && !existsSync(marker)) {
    writeFileSync(marker, '1')
    result = 'not json at all'
  } else {
    result = process.env.FAKE_RESULT ?? '{}'
  }
  process.stdout.write(JSON.stringify({ type: 'result', is_error: false, result }))
})
```

The repo is `"type": "module"`, so these extensionless scripts would otherwise run as ESM and `claude-flaky`'s `require('node:fs')` would throw "require is not defined". Scope the whole directory to CommonJS with a marker package.json, then make the binaries executable:

`fixtures/fake-claude/package.json`:
```json
{ "type": "commonjs" }
```

```bash
chmod +x fixtures/fake-claude/claude-*
```

- [ ] **Step 2: Write failing tests**

`tests/claude.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { checkClaude, ClaudeError, runClaude } from '../src/ai/claude.js'

const cfg = (binary: string, timeoutMs = 5000) =>
  ({ binary: `fixtures/fake-claude/${binary}`, model: 'sonnet', timeoutMs })

describe('runClaude', () => {
  it('returns the envelope result string', async () => {
    process.env.FAKE_RESULT = 'hello world'
    await expect(runClaude('hi', cfg('claude-ok'))).resolves.toBe('hello world')
    delete process.env.FAKE_RESULT
  })

  it('throws parse error on non-JSON stdout', async () => {
    await expect(runClaude('hi', cfg('claude-bad'))).rejects.toMatchObject({ kind: 'parse' })
  })

  it('times out and kills a slow claude', async () => {
    await expect(runClaude('hi', cfg('claude-slow', 300))).rejects.toMatchObject({ kind: 'timeout' })
  })

  it('throws spawn error for a missing binary', async () => {
    await expect(runClaude('hi', cfg('does-not-exist'))).rejects.toBeInstanceOf(ClaudeError)
  })
})

describe('checkClaude', () => {
  it('reports missing binary as not ok', async () => {
    expect((await checkClaude('fixtures/fake-claude/does-not-exist')).ok).toBe(false)
  })
})
```

- [ ] **Step 3: Run to verify failure**

Run: `npm test -- claude`
Expected: FAIL — module not found.

- [ ] **Step 4: Implement the adapter**

`src/ai/claude.ts`:
```ts
import { spawn } from 'node:child_process'

export interface ClaudeConfig {
  binary: string
  model: string
  timeoutMs: number
}

export class ClaudeError extends Error {
  constructor(message: string, readonly kind: 'spawn' | 'timeout' | 'exit' | 'parse') {
    super(message)
    this.name = 'ClaudeError'
  }
}

export function runClaude(prompt: string, cfg: ClaudeConfig): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cfg.binary, ['-p', '--output-format', 'json', '--model', cfg.model], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let out = ''
    let err = ''
    let settled = false
    const fail = (e: ClaudeError) => {
      if (!settled) {
        settled = true
        reject(e)
      }
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      fail(new ClaudeError(`claude timed out after ${cfg.timeoutMs}ms`, 'timeout'))
    }, cfg.timeoutMs)
    child.on('error', (e) => {
      clearTimeout(timer)
      fail(new ClaudeError(`failed to start ${cfg.binary}: ${e.message}`, 'spawn'))
    })
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('close', (code) => {
      clearTimeout(timer)
      if (settled) return
      if (code !== 0) return fail(new ClaudeError(`claude exited ${code}: ${err.slice(0, 300)}`, 'exit'))
      try {
        const envelope = JSON.parse(out) as { is_error?: boolean; result?: unknown }
        if (envelope.is_error) {
          return fail(new ClaudeError(`claude error: ${String(envelope.result).slice(0, 300)}`, 'exit'))
        }
        if (typeof envelope.result !== 'string') {
          return fail(new ClaudeError('claude envelope has no result string', 'parse'))
        }
        settled = true
        resolve(envelope.result)
      } catch {
        fail(new ClaudeError(`claude stdout was not JSON: ${out.slice(0, 200)}`, 'parse'))
      }
    })
    child.stdin.end(prompt)
  })
}

export function checkClaude(binary: string): Promise<{ ok: boolean; version: string | null }> {
  return new Promise((resolve) => {
    const child = spawn(binary, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    child.on('error', () => resolve({ ok: false, version: null }))
    child.stdout.on('data', (d) => (out += d))
    child.on('close', (code) => {
      resolve(code === 0 ? { ok: true, version: out.trim() } : { ok: false, version: null })
    })
  })
}
```

- [ ] **Step 5: Run tests**

Run: `npm test -- claude`
Expected: PASS (5 tests).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: headless claude adapter with timeout + fake binaries for tests"
```

---

### Task 9: AI context, generation service & saves

**Files:**
- Create: `src/schemas/generated.ts`, `src/ai/context.ts`, `src/ai/generate.ts`, `src/ai/save.ts`, `tests/generate.test.ts`, `tests/aiSave.test.ts`

**Interfaces:**
- Consumes: `runClaude`, `ClaudeConfig`, `ClaudeError` (Task 8); `Campaign` (Task 4); `readLogTail` (Task 5); `slugify`, `atomicWriteFile`, `readTextIfExists` (Task 2); `EncountersFileSchema`, `Thread` (Task 3).
- Produces:
  - `src/schemas/generated.ts`: `NpcGenSchema`, `EncounterGenSchema`, `LootGenSchema`, `NamesGenSchema`, `RulingGenSchema`, `ImprovGenSchema`, `RecapGenSchema` + inferred types (`NpcGen`, `EncounterGen`, `RecapGen`, …).
  - `buildContext(campaign: Campaign, logTail: string[], sceneHint?: string): string`
  - `GenerateRequestSchema` / `type GenerateRequest = { type: 'npc'|'encounter'|'loot'|'names'|'ruling'|'improv'; hint?: string; scene?: string }`
  - `askJson<T>(prompt: string, schema: z.ZodType<T>, cfg: ClaudeConfig): Promise<T>` — strict-JSON ask, strips fences, ONE retry with a reminder, then throws `GenerateError`.
  - `generate(req: GenerateRequest, context: string, cfg: ClaudeConfig, monsterSlugs?: string[]): Promise<unknown>`
  - `generateRecap(sessionLog: string, threads: Thread[], cfg: ClaudeConfig): Promise<RecapGen>`
  - `class GenerateError extends Error`
  - `stripFences(raw: string): string`
  - `saveGeneratedNpc(dir: string, gen: NpcGen): Promise<string>` — writes `npcs/<slug>.md` with `improvised: true`; suffixes slug on collision; returns relative path.
  - `saveGeneratedEncounter(dir: string, adventureSlug: string, gen: EncounterGen): Promise<string>` — appends to that adventure's `encounters.yaml` (creates it if missing); returns relative path.

- [ ] **Step 1: Write schemas**

`src/schemas/generated.ts`:
```ts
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
```

- [ ] **Step 2: Write failing tests**

`tests/generate.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadCampaign } from '../src/campaign/loader.js'
import { buildContext, generate, generateRecap, GenerateError, stripFences } from '../src/ai/generate.js'

const cfg = (binary: string) => ({ binary: `fixtures/fake-claude/${binary}`, model: 'sonnet', timeoutMs: 5000 })

describe('stripFences', () => {
  it('removes markdown fences', () => {
    expect(stripFences('```json\n{"a":1}\n```')).toBe('{"a":1}')
    expect(stripFences('{"a":1}')).toBe('{"a":1}')
  })
})

describe('buildContext', () => {
  it('includes party, threads, npcs, log tail and scene hint', async () => {
    const c = await loadCampaign('fixtures/test-campaign')
    const ctx = buildContext(c, ['- 19:04 Session started'], 'the cellar, scene 2')
    expect(ctx).toContain('Brynn (Fighter 3, 28/28 hp)')
    expect(ctx).toContain('Tam (Wizard 3, 12/17 hp, poisoned)')
    expect(ctx).toContain("Clear Mira's cellar")
    expect(ctx).toContain('Mira Tavernkeep')
    expect(ctx).toContain('CURRENT SCENE: the cellar, scene 2')
    expect(ctx).toContain('- 19:04 Session started')
  })
})

describe('generate', () => {
  it('parses a valid npc response', async () => {
    process.env.FAKE_RESULT = JSON.stringify({ name: 'Yeska', role: 'candlemaker', voice: 'whispers', wants: 'safety' })
    const out = await generate({ type: 'npc' }, 'CTX', cfg('claude-ok'))
    expect(out).toMatchObject({ name: 'Yeska' })
    delete process.env.FAKE_RESULT
  })

  it('retries once on malformed output, then succeeds', async () => {
    process.env.FAKE_MARKER = join(mkdtempSync(join(tmpdir(), 'flaky-')), 'marker')
    process.env.FAKE_RESULT = JSON.stringify({ names: ['Ana', 'Boro', 'Cela'] })
    const out = await generate({ type: 'names' }, 'CTX', cfg('claude-flaky'))
    expect(out).toMatchObject({ names: ['Ana', 'Boro', 'Cela'] })
    delete process.env.FAKE_MARKER
    delete process.env.FAKE_RESULT
  })

  it('throws GenerateError when output stays invalid', async () => {
    process.env.FAKE_RESULT = 'still not json'
    await expect(generate({ type: 'npc' }, 'CTX', cfg('claude-ok'))).rejects.toBeInstanceOf(GenerateError)
    delete process.env.FAKE_RESULT
  })
})

describe('generateRecap', () => {
  it('parses recap with thread updates', async () => {
    process.env.FAKE_RESULT = JSON.stringify({ recap: 'They cleared the cellar.', completedThreads: [0], newThreads: ['Where does the tunnel lead? '] })
    const out = await generateRecap('- 19:04 Session started', [{ done: false, text: 'Clear the cellar' }], cfg('claude-ok'))
    expect(out.completedThreads).toEqual([0])
    delete process.env.FAKE_RESULT
  })
})
```

`tests/aiSave.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tempCampaign } from './helpers/tempCampaign.js'
import { saveGeneratedEncounter, saveGeneratedNpc } from '../src/ai/save.js'
import { loadCampaign } from '../src/campaign/loader.js'

describe('saveGeneratedNpc', () => {
  it('writes a valid npc file tagged improvised, avoiding slug collisions', async () => {
    const dir = tempCampaign()
    const gen = { name: 'Mira Tavernkeep', role: 'imposter', voice: 'oily', wants: 'the inn' }
    const path = await saveGeneratedNpc(dir, gen)
    expect(path).toBe('npcs/mira-tavernkeep-2.md') // collision with fixture NPC
    const c = await loadCampaign(dir)
    expect(c.problems).toEqual([])
    const saved = c.npcs.find((n) => n.slug === 'mira-tavernkeep-2')
    expect(saved).toMatchObject({ name: 'Mira Tavernkeep', improvised: true })
  })
})

describe('saveGeneratedEncounter', () => {
  it('appends to the adventure encounters.yaml and stays valid', async () => {
    const dir = tempCampaign()
    const gen = { name: 'Tunnel Ambush', monsters: [{ ref: 'goblin', count: 3 }], notes: 'Dark tunnel.' }
    const path = await saveGeneratedEncounter(dir, 'goblin-cellar', gen)
    expect(path).toBe('adventures/goblin-cellar/encounters.yaml')
    const c = await loadCampaign(dir)
    expect(c.problems).toEqual([])
    expect(c.adventures[0].encounters.map((e) => e.slug)).toEqual(['cellar-goblins', 'tunnel-ambush'])
  })
})
```

- [ ] **Step 3: Run to verify failure**

Run: `npm test -- generate aiSave`
Expected: FAIL — modules not found.

- [ ] **Step 4: Implement context, generate, save**

`src/ai/context.ts`:
```ts
import type { Campaign } from '../campaign/loader.js'

export function buildContext(campaign: Campaign, logTail: string[], sceneHint?: string): string {
  const party = campaign.meta.party
    .map((p) => {
      const st = campaign.partyState[p.character]
      const hp = st ? `${st.hp}/${p.maxHp} hp` : `${p.maxHp} hp`
      const conds = st && st.conditions.length ? `, ${st.conditions.join('/')}` : ''
      return `${p.character} (${p.class} ${p.level}, ${hp}${conds})`
    })
    .join('; ')
  const threads = campaign.threads.filter((t) => !t.done).map((t) => `- ${t.text}`).join('\n')
  const npcs = campaign.npcs.slice(0, 12).map((n) => `- ${n.name} (${n.role ?? 'npc'}, ${n.status})`).join('\n')
  return [
    `CAMPAIGN: ${campaign.meta.name} (D&D 5e)`,
    `PARTY: ${party || 'unknown'}`,
    sceneHint ? `CURRENT SCENE: ${sceneHint}` : '',
    threads ? `OPEN THREADS:\n${threads}` : '',
    npcs ? `KNOWN NPCS:\n${npcs}` : '',
    logTail.length ? `TONIGHT SO FAR:\n${logTail.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n\n')
}
```

`src/ai/generate.ts`:
```ts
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

export async function askJson<T>(prompt: string, schema: z.ZodType<T>, cfg: ClaudeConfig): Promise<T> {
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
```

`src/ai/save.ts`:
```ts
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
```

- [ ] **Step 5: Run tests**

Run: `npm test -- generate aiSave`
Expected: PASS (8 tests).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: AI context assembly, typed generation with retry, improv saves"
```

---

### Task 10: App context, Express app & content routes

**Files:**
- Create: `src/http/ctx.ts`, `src/http/wrap.ts`, `src/http/app.ts`, `src/http/routes/content.ts`, `tests/httpContent.test.ts`

**Interfaces:**
- Consumes: `loadCampaign` (Task 4), `loadSrd`/`mergeMonsters`/`searchByName` (Task 6), `serializeThreads` (Task 3), `atomicWriteFile` (Task 2), `ClaudeConfig` (Task 8).
- Produces:
  - `interface AppCtx { dir: string; srd: Srd; claude: ClaudeConfig; claudeStatus: { ok: boolean; version: string | null }; bus: EventEmitter; getCampaign(): Promise<Campaign>; invalidate(): void }`
  - `createCtx(opts: { dir; srd; claude; claudeStatus }): AppCtx` — memoizes `loadCampaign` until `invalidate()`.
  - `h(fn: (req, res) => Promise<void>): RequestHandler` — async wrapper routing rejections to the error middleware.
  - `createApp(ctx: AppCtx): express.Express` — JSON body parsing, all route groups, static `ui/dist` (when built) with SPA fallback for non-`/api` paths, error middleware (ZodError → 422 `{error}`, anything else → 500 `{error}`).
  - Content endpoints:
    - `GET /api/status` → `{ campaign, ai: { ok, version, model }, problems: number }`
    - `GET /api/campaign` → `{ meta, partyState }`
    - `GET /api/adventures` → `{ adventures: [{ slug, title, scenes }] }`
    - `GET /api/adventures/:slug` → `{ adventure }` (full, incl. outline + encounters) | 404
    - `GET /api/npcs` → `{ npcs }`; `GET /api/npcs/:slug` → `{ npc }` | 404 (same pair for locations)
    - `GET /api/threads` → `{ threads }`; `PATCH /api/threads` body `{ index, done }` → rewrites `threads.md`, invalidates, returns `{ threads }`
    - `GET /api/rules/monsters?q=` → `{ monsters }` (SRD+homebrew merged; full stat blocks); same for `/api/rules/spells`, `/api/rules/conditions` (SRD only; conditions with empty `q` returns ALL)
    - `GET /api/problems` → `{ problems }`

- [ ] **Step 1: Write failing tests**

`tests/httpContent.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { createApp } from '../src/http/app.js'
import { createCtx } from '../src/http/ctx.js'
import { loadSrd } from '../src/srd/index.js'
import { tempCampaign } from './helpers/tempCampaign.js'

let app: Express
beforeEach(async () => {
  const ctx = createCtx({
    dir: tempCampaign(),
    srd: await loadSrd('fixtures/mini-srd'),
    claude: { binary: 'fixtures/fake-claude/claude-ok', model: 'sonnet', timeoutMs: 5000 },
    claudeStatus: { ok: true, version: 'fake 1.0' },
  })
  app = createApp(ctx)
})

describe('content routes', () => {
  it('GET /api/status reports campaign, ai and problem count', async () => {
    const res = await request(app).get('/api/status').expect(200)
    expect(res.body).toEqual({
      campaign: 'Test Campaign',
      ai: { ok: true, version: 'fake 1.0', model: 'sonnet' },
      problems: 0,
    })
  })

  it('GET /api/campaign returns meta + party state', async () => {
    const res = await request(app).get('/api/campaign').expect(200)
    expect(res.body.meta.party).toHaveLength(2)
    expect(res.body.partyState.Tam.hp).toBe(12)
  })

  it('GET /api/adventures/:slug returns full adventure, 404 for unknown', async () => {
    const res = await request(app).get('/api/adventures/goblin-cellar').expect(200)
    expect(res.body.adventure.scenes).toHaveLength(2)
    expect(res.body.adventure.encounters[0].slug).toBe('cellar-goblins')
    await request(app).get('/api/adventures/nope').expect(404)
  })

  it('PATCH /api/threads toggles and persists', async () => {
    await request(app).patch('/api/threads').send({ index: 0, done: true }).expect(200)
    const res = await request(app).get('/api/threads').expect(200)
    expect(res.body.threads[0].done).toBe(true)
  })

  it('rules search merges homebrew over SRD', async () => {
    const res = await request(app).get('/api/rules/monsters?q=cellar').expect(200)
    expect(res.body.monsters.map((m: { slug: string }) => m.slug)).toEqual(['cellar-rat'])
    const all = await request(app).get('/api/rules/conditions').expect(200)
    expect(all.body.conditions).toHaveLength(2)
  })

  it('unknown /api path returns JSON 404, invalid body returns 422', async () => {
    await request(app).get('/api/nope').expect(404)
    await request(app).patch('/api/threads').send({ index: 'zero', done: true }).expect(422)
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- httpContent`
Expected: FAIL — modules not found.

- [ ] **Step 3: Implement ctx, wrap, content routes, app**

`src/http/ctx.ts`:
```ts
import { EventEmitter } from 'node:events'
import { loadCampaign, type Campaign } from '../campaign/loader.js'
import type { ClaudeConfig } from '../ai/claude.js'
import type { Srd } from '../srd/index.js'

export interface AppCtx {
  dir: string
  srd: Srd
  claude: ClaudeConfig
  claudeStatus: { ok: boolean; version: string | null }
  bus: EventEmitter
  getCampaign(): Promise<Campaign>
  invalidate(): void
}

export function createCtx(opts: {
  dir: string
  srd: Srd
  claude: ClaudeConfig
  claudeStatus: { ok: boolean; version: string | null }
}): AppCtx {
  let cache: Promise<Campaign> | null = null
  return {
    ...opts,
    bus: new EventEmitter(),
    getCampaign() {
      cache ??= loadCampaign(opts.dir)
      return cache
    },
    invalidate() {
      cache = null
    },
  }
}
```

`src/http/wrap.ts`:
```ts
import type { NextFunction, Request, RequestHandler, Response } from 'express'

export const h = (fn: (req: Request, res: Response) => Promise<void>): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next)
  }
```

`src/http/routes/content.ts`:
```ts
import { Router } from 'express'
import { join } from 'node:path'
import { z } from 'zod'
import { atomicWriteFile } from '../../lib/fsx.js'
import { serializeThreads } from '../../schemas/parse.js'
import { mergeMonsters, searchByName } from '../../srd/index.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

export function contentRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.get('/api/status', h(async (req, res) => {
    const c = await ctx.getCampaign()
    res.json({
      campaign: c.meta.name,
      ai: { ...ctx.claudeStatus, model: ctx.claude.model },
      problems: c.problems.length,
    })
  }))

  r.get('/api/campaign', h(async (req, res) => {
    const c = await ctx.getCampaign()
    res.json({ meta: c.meta, partyState: c.partyState })
  }))

  r.get('/api/problems', h(async (req, res) => {
    res.json({ problems: (await ctx.getCampaign()).problems })
  }))

  r.get('/api/adventures', h(async (req, res) => {
    const c = await ctx.getCampaign()
    res.json({ adventures: c.adventures.map(({ slug, title, scenes }) => ({ slug, title, scenes })) })
  }))

  r.get('/api/adventures/:slug', h(async (req, res) => {
    const adv = (await ctx.getCampaign()).adventures.find((a) => a.slug === req.params.slug)
    if (!adv) {
      res.status(404).json({ error: 'adventure not found' })
      return
    }
    res.json({ adventure: adv })
  }))

  r.get('/api/npcs', h(async (req, res) => {
    res.json({ npcs: (await ctx.getCampaign()).npcs })
  }))

  r.get('/api/npcs/:slug', h(async (req, res) => {
    const npc = (await ctx.getCampaign()).npcs.find((n) => n.slug === req.params.slug)
    if (!npc) {
      res.status(404).json({ error: 'npc not found' })
      return
    }
    res.json({ npc })
  }))

  r.get('/api/locations', h(async (req, res) => {
    res.json({ locations: (await ctx.getCampaign()).locations })
  }))

  r.get('/api/locations/:slug', h(async (req, res) => {
    const loc = (await ctx.getCampaign()).locations.find((l) => l.slug === req.params.slug)
    if (!loc) {
      res.status(404).json({ error: 'location not found' })
      return
    }
    res.json({ location: loc })
  }))

  r.get('/api/threads', h(async (req, res) => {
    res.json({ threads: (await ctx.getCampaign()).threads })
  }))

  r.patch('/api/threads', h(async (req, res) => {
    const { index, done } = z.object({ index: z.number().int().min(0), done: z.boolean() }).parse(req.body)
    const c = await ctx.getCampaign()
    if (index >= c.threads.length) {
      res.status(404).json({ error: 'thread not found' })
      return
    }
    const threads = c.threads.map((t, i) => (i === index ? { ...t, done } : t))
    await atomicWriteFile(join(ctx.dir, 'threads.md'), serializeThreads(threads))
    ctx.invalidate()
    res.json({ threads })
  }))

  r.get('/api/rules/monsters', h(async (req, res) => {
    const c = await ctx.getCampaign()
    const all = mergeMonsters(ctx.srd.monsters, c.homebrew)
    res.json({ monsters: searchByName(all, String(req.query.q ?? '')) })
  }))

  r.get('/api/rules/spells', h(async (req, res) => {
    res.json({ spells: searchByName(ctx.srd.spells, String(req.query.q ?? '')) })
  }))

  r.get('/api/rules/conditions', h(async (req, res) => {
    const q = String(req.query.q ?? '')
    res.json({ conditions: q ? searchByName(ctx.srd.conditions, q) : ctx.srd.conditions })
  }))

  return r
}
```

`src/http/app.ts`:
```ts
import express, { type NextFunction, type Request, type Response } from 'express'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ZodError } from 'zod'
import type { AppCtx } from './ctx.js'
import { contentRoutes } from './routes/content.js'
import { combatRoutes } from './routes/combat.js'
import { sessionRoutes } from './routes/session.js'
import { aiRoutes } from './routes/ai.js'
import { sseHandler } from './sse.js'

export function createApp(ctx: AppCtx): express.Express {
  const app = express()
  app.use(express.json())
  app.get('/api/events', sseHandler(ctx.bus))
  app.use(contentRoutes(ctx))
  app.use(combatRoutes(ctx))
  app.use(sessionRoutes(ctx))
  app.use(aiRoutes(ctx))
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({ error: 'not found' })
  })

  const uiDist = join(dirname(fileURLToPath(import.meta.url)), '../../ui/dist')
  if (existsSync(uiDist)) {
    app.use(express.static(uiDist))
    app.use((req: Request, res: Response) => {
      res.sendFile(join(uiDist, 'index.html'))
    })
  }

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    void next
    if (err instanceof ZodError) {
      res.status(422).json({ error: err.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
      return
    }
    res.status(500).json({ error: (err as Error).message })
  })
  return app
}
```

NOTE for this step: `combatRoutes`, `sessionRoutes`, `aiRoutes`, `sseHandler` don't exist yet. Create minimal placeholders so this task compiles and its tests pass; Tasks 11–12 replace them with real implementations:

`src/http/routes/combat.ts` (placeholder): `import { Router } from 'express'` … `export function combatRoutes(_ctx: AppCtx): Router { return Router() }` — same one-liner pattern for `src/http/routes/session.ts` and `src/http/routes/ai.ts`.
`src/http/sse.ts` (placeholder):
```ts
import type { EventEmitter } from 'node:events'
import type { Request, Response } from 'express'

export function sseHandler(bus: EventEmitter) {
  void bus
  return (req: Request, res: Response) => {
    res.status(501).json({ error: 'not implemented' })
  }
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- httpContent`
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: express app, app context cache, content API routes"
```

---

### Task 11: Combat & session routes

**Files:**
- Modify: `src/http/routes/combat.ts`, `src/http/routes/session.ts` (replace placeholders)
- Create: `tests/httpCombat.test.ts`, `tests/httpSession.test.ts`

**Interfaces:**
- Consumes: combat engine + store (Task 7), session log (Task 5), `generateRecap` + `RecapGenSchema` types (Task 9), `abilityMod` (Task 3), `mergeMonsters` (Task 6), `appendRecap`, `serializeThreads`.
- Produces:
  - `GET /api/combat` → `{ combat: CombatState | null }`
  - `POST /api/combat/start` body `{ encounter?: { adventure: string; slug: string }, adhoc?: { name: string; monsters: [{ref, count}] }, initiative?: Record<string, number> }` → seeds PCs from roster (current hp from `partyState`, initiative from map or 0) + foes from monster refs (hp = monster hp, initiative from map — keyed by instance name, e.g. `"Goblin 1"` — or rolled `d20 + dex mod`); 409 if combat already active; 422 on unknown ref; logs "Combat started: <name>"; returns `{ combat }`.
  - `PATCH /api/combat` body is a discriminated union on `action`: `damage`/`heal` `{id, amount}`, `condition-add`/`condition-remove` `{id, condition}`, `initiative` `{id, value}`, `next` `{}`, `add` `{ref}` (one monster, rolled initiative), `remove` `{id}` → applies engine fn, persists, returns `{ combat }`; 404 if no active combat.
  - `POST /api/combat/end` → appends `summarize(state)` to session log, syncs each PC's `hp`/`conditions` back into `state/party.json` (via `savePartyState`, preserving other fields), clears `combat.json`, invalidates the campaign cache, returns `{ summary }`.
  - `POST /api/session/start` → `{ file, created }`; `POST /api/session/log` body `{ text }` → 204; `GET /api/session/today` → `{ lines }`.
  - `POST /api/session/end` → AI recap proposal `{ recap, completedThreads, newThreads }` (502 on AI failure).
  - `POST /api/session/end/confirm` body `{ recap, completedThreads: number[], newThreads: string[] }` → `appendRecap`, logs "Session ended", rewrites `threads.md` (mark done + append new), invalidates; 204.

- [ ] **Step 1: Write failing tests**

`tests/httpCombat.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createApp } from '../src/http/app.js'
import { createCtx } from '../src/http/ctx.js'
import { loadSrd } from '../src/srd/index.js'
import { tempCampaign } from './helpers/tempCampaign.js'

let app: Express
let dir: string
beforeEach(async () => {
  dir = tempCampaign()
  const ctx = createCtx({
    dir,
    srd: await loadSrd('fixtures/mini-srd'),
    claude: { binary: 'fixtures/fake-claude/claude-ok', model: 'sonnet', timeoutMs: 5000 },
    claudeStatus: { ok: true, version: 'fake' },
  })
  app = createApp(ctx)
})

const start = () =>
  request(app).post('/api/combat/start').send({
    encounter: { adventure: 'goblin-cellar', slug: 'cellar-goblins' },
    initiative: { Brynn: 15, Tam: 8, 'Goblin 1': 12, 'Goblin 2': 5 },
  })

describe('combat routes', () => {
  it('starts from an encounter: roster + monsters, given initiative, persisted', async () => {
    const res = await start().expect(200)
    expect(res.body.combat.combatants.map((c: { id: string }) => c.id))
      .toEqual(['brynn', 'goblin-1', 'tam', 'goblin-2'])
    // Tam enters at current hp from party.json (12), not maxHp
    expect(res.body.combat.combatants.find((c: { id: string }) => c.id === 'tam').hp).toBe(12)
    const persisted = JSON.parse(await readFile(join(dir, 'state', 'combat.json'), 'utf8'))
    expect(persisted.encounterName).toBe('Cellar Goblins')
    await start().expect(409)
  })

  it('applies damage and turn advance via PATCH, persisting every change', async () => {
    await start()
    const dmg = await request(app).patch('/api/combat')
      .send({ action: 'damage', id: 'goblin-1', amount: 7 }).expect(200)
    expect(dmg.body.combat.combatants.find((c: { id: string }) => c.id === 'goblin-1').hp).toBe(0)
    const next = await request(app).patch('/api/combat').send({ action: 'next' }).expect(200)
    expect(next.body.combat.turnIndex).toBe(2) // skips dead goblin-1
  })

  it('rejects unknown monster refs and missing combat', async () => {
    await request(app).post('/api/combat/start')
      .send({ adhoc: { name: 'X', monsters: [{ ref: 'tarrasque', count: 1 }] } }).expect(422)
    await request(app).patch('/api/combat').send({ action: 'next' }).expect(404)
  })

  it('end logs a summary, clears state, and syncs PC hp back to party.json', async () => {
    await start()
    await request(app).patch('/api/combat').send({ action: 'damage', id: 'brynn', amount: 10 }).expect(200)
    const res = await request(app).post('/api/combat/end').expect(200)
    expect(res.body.summary).toContain('Combat ended (Cellar Goblins')
    expect((await request(app).get('/api/combat')).body.combat).toBeNull()
    const today = await request(app).get('/api/session/today').expect(200)
    expect(today.body.lines.some((l: string) => l.includes('Combat ended'))).toBe(true)
    const party = JSON.parse(await readFile(join(dir, 'state', 'party.json'), 'utf8'))
    expect(party.Brynn.hp).toBe(18) // 28 - 10, written back on end
    expect(party.Tam.hp).toBe(12) // untouched PC keeps current value
  })
})
```

`tests/httpSession.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { createApp } from '../src/http/app.js'
import { createCtx } from '../src/http/ctx.js'
import { loadSrd } from '../src/srd/index.js'
import { tempCampaign } from './helpers/tempCampaign.js'

let app: Express
beforeEach(async () => {
  const ctx = createCtx({
    dir: tempCampaign(),
    srd: await loadSrd('fixtures/mini-srd'),
    claude: { binary: 'fixtures/fake-claude/claude-ok', model: 'sonnet', timeoutMs: 5000 },
    claudeStatus: { ok: true, version: 'fake' },
  })
  app = createApp(ctx)
})

describe('session routes', () => {
  it('start is idempotent; log lines appear in today', async () => {
    expect((await request(app).post('/api/session/start').expect(200)).body.created).toBe(true)
    expect((await request(app).post('/api/session/start').expect(200)).body.created).toBe(false)
    await request(app).post('/api/session/log').send({ text: 'Party met Mira' }).expect(204)
    const today = await request(app).get('/api/session/today').expect(200)
    expect(today.body.lines.at(-1)).toContain('Party met Mira')
  })

  it('end proposes an AI recap; confirm writes recap + threads', async () => {
    await request(app).post('/api/session/start')
    process.env.FAKE_RESULT = JSON.stringify({
      recap: 'The party took the cellar job.',
      completedThreads: [0],
      newThreads: ['Explore the smuggler tunnel'],
    })
    const proposal = await request(app).post('/api/session/end').expect(200)
    expect(proposal.body.recap).toContain('cellar job')
    delete process.env.FAKE_RESULT
    await request(app).post('/api/session/end/confirm').send(proposal.body).expect(204)
    const threads = (await request(app).get('/api/threads').expect(200)).body.threads
    expect(threads[0].done).toBe(true)
    expect(threads.at(-1).text).toBe('Explore the smuggler tunnel')
    const today = (await request(app).get('/api/session/today')).body.lines
    expect(today.at(-1)).toContain('Session ended')
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- httpCombat httpSession`
Expected: FAIL (placeholder routers return nothing).

- [ ] **Step 3: Implement combat routes**

`src/http/routes/combat.ts`:
```ts
import { Router } from 'express'
import { z } from 'zod'
import {
  addCombatant, createCombat, nextTurn, removeCombatant, summarize,
  withCondition, withDamage, withHeal, withInitiative, withoutCondition,
  type NewCombatant,
} from '../../combat/engine.js'
import { clearCombat, loadCombat, saveCombat, savePartyState } from '../../combat/store.js'
import { appendLog } from '../../session/log.js'
import { abilityMod, type Monster } from '../../schemas/monster.js'
import type { CombatState } from '../../schemas/state.js'
import { mergeMonsters } from '../../srd/index.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

const StartSchema = z.object({
  encounter: z.object({ adventure: z.string(), slug: z.string() }).optional(),
  adhoc: z.object({
    name: z.string().min(1),
    monsters: z.array(z.object({ ref: z.string(), count: z.number().int().min(1) })).min(1),
  }).optional(),
  initiative: z.record(z.string(), z.number().int()).default({}),
})

const PatchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('damage'), id: z.string(), amount: z.number().int().positive() }),
  z.object({ action: z.literal('heal'), id: z.string(), amount: z.number().int().positive() }),
  z.object({ action: z.literal('condition-add'), id: z.string(), condition: z.string().min(1) }),
  z.object({ action: z.literal('condition-remove'), id: z.string(), condition: z.string().min(1) }),
  z.object({ action: z.literal('initiative'), id: z.string(), value: z.number().int() }),
  z.object({ action: z.literal('next') }),
  z.object({ action: z.literal('add'), ref: z.string() }),
  z.object({ action: z.literal('remove'), id: z.string() }),
])

const rollInitiative = (m: Monster) => 1 + Math.floor(Math.random() * 20) + abilityMod(m.abilities.dex)

function foeEntrant(m: Monster, name: string, initiative: number | undefined): NewCombatant {
  return {
    name, side: 'foe',
    initiative: initiative ?? rollInitiative(m),
    hp: m.hp, maxHp: m.hp, ac: m.ac, conditions: [], monsterRef: m.slug,
  }
}

export function combatRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.get('/api/combat', h(async (req, res) => {
    res.json({ combat: await loadCombat(ctx.dir) })
  }))

  r.post('/api/combat/start', h(async (req, res) => {
    const body = StartSchema.parse(req.body)
    if ((await loadCombat(ctx.dir)) !== null) {
      res.status(409).json({ error: 'combat already active' })
      return
    }
    const c = await ctx.getCampaign()
    let name: string
    let refs: { ref: string; count: number }[]
    if (body.encounter) {
      const adv = c.adventures.find((a) => a.slug === body.encounter?.adventure)
      const enc = adv?.encounters.find((e) => e.slug === body.encounter?.slug)
      if (!enc) {
        res.status(404).json({ error: 'encounter not found' })
        return
      }
      name = enc.name
      refs = enc.monsters
    } else if (body.adhoc) {
      name = body.adhoc.name
      refs = body.adhoc.monsters
    } else {
      res.status(422).json({ error: 'encounter or adhoc required' })
      return
    }

    const monsters = mergeMonsters(ctx.srd.monsters, c.homebrew)
    const entrants: NewCombatant[] = c.meta.party.map((p) => ({
      name: p.character, side: 'pc' as const,
      initiative: body.initiative[p.character] ?? 0,
      hp: c.partyState[p.character]?.hp ?? p.maxHp,
      maxHp: p.maxHp, ac: p.ac, conditions: [],
    }))
    for (const { ref, count } of refs) {
      const m = monsters.find((x) => x.slug === ref)
      if (!m) {
        res.status(422).json({ error: `unknown monster ref: ${ref}` })
        return
      }
      for (let i = 1; i <= count; i++) {
        const instanceName = count > 1 ? `${m.name} ${i}` : m.name
        entrants.push(foeEntrant(m, instanceName, body.initiative[instanceName]))
      }
    }
    const state = createCombat(name, entrants)
    await saveCombat(ctx.dir, state)
    await appendLog(ctx.dir, `Combat started: ${name}`)
    res.json({ combat: state })
  }))

  r.patch('/api/combat', h(async (req, res) => {
    const body = PatchSchema.parse(req.body)
    const state = await loadCombat(ctx.dir)
    if (state === null) {
      res.status(404).json({ error: 'no active combat' })
      return
    }
    let next: CombatState
    switch (body.action) {
      case 'damage': next = withDamage(state, body.id, body.amount); break
      case 'heal': next = withHeal(state, body.id, body.amount); break
      case 'condition-add': next = withCondition(state, body.id, body.condition); break
      case 'condition-remove': next = withoutCondition(state, body.id, body.condition); break
      case 'initiative': next = withInitiative(state, body.id, body.value); break
      case 'next': next = nextTurn(state); break
      case 'remove': next = removeCombatant(state, body.id); break
      case 'add': {
        const c = await ctx.getCampaign()
        const m = mergeMonsters(ctx.srd.monsters, c.homebrew).find((x) => x.slug === body.ref)
        if (!m) {
          res.status(422).json({ error: `unknown monster ref: ${body.ref}` })
          return
        }
        next = addCombatant(state, foeEntrant(m, m.name, undefined))
        break
      }
    }
    await saveCombat(ctx.dir, next)
    res.json({ combat: next })
  }))

  r.post('/api/combat/end', h(async (req, res) => {
    const state = await loadCombat(ctx.dir)
    if (state === null) {
      res.status(404).json({ error: 'no active combat' })
      return
    }
    const summary = summarize(state)
    await appendLog(ctx.dir, summary)
    // sync PC hp/conditions back to state/party.json (spec §3: app owns party state)
    const c = await ctx.getCampaign()
    const partyState = { ...c.partyState }
    for (const pc of state.combatants.filter((x) => x.side === 'pc')) {
      partyState[pc.name] = { ...partyState[pc.name], hp: pc.hp, conditions: pc.conditions }
    }
    await savePartyState(ctx.dir, partyState)
    await clearCombat(ctx.dir)
    ctx.invalidate()
    res.json({ summary })
  }))

  return r
}
```

- [ ] **Step 4: Implement session routes**

`src/http/routes/session.ts`:
```ts
import { Router } from 'express'
import { join } from 'node:path'
import { z } from 'zod'
import { generateRecap, GenerateError } from '../../ai/generate.js'
import { ClaudeError } from '../../ai/claude.js'
import { atomicWriteFile } from '../../lib/fsx.js'
import { serializeThreads } from '../../schemas/parse.js'
import { appendLog, appendRecap, readLogTail, readToday, startSession } from '../../session/log.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

const ConfirmSchema = z.object({
  recap: z.string().min(1),
  completedThreads: z.array(z.number().int().min(0)).default([]),
  newThreads: z.array(z.string().min(1)).default([]),
})

export function sessionRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.post('/api/session/start', h(async (req, res) => {
    res.json(await startSession(ctx.dir))
  }))

  r.post('/api/session/log', h(async (req, res) => {
    const { text } = z.object({ text: z.string().min(1).max(300) }).parse(req.body)
    await appendLog(ctx.dir, text)
    res.status(204).end()
  }))

  r.get('/api/session/today', h(async (req, res) => {
    res.json({ lines: await readLogTail(ctx.dir, 1000) })
  }))

  r.post('/api/session/end', h(async (req, res) => {
    const log = await readToday(ctx.dir)
    const { threads } = await ctx.getCampaign()
    try {
      res.json(await generateRecap(log, threads, ctx.claude))
    } catch (e) {
      if (e instanceof ClaudeError || e instanceof GenerateError) {
        res.status(502).json({ error: e.message })
        return
      }
      throw e
    }
  }))

  r.post('/api/session/end/confirm', h(async (req, res) => {
    const body = ConfirmSchema.parse(req.body)
    const { threads } = await ctx.getCampaign()
    const done = new Set(body.completedThreads)
    const updated = [
      ...threads.map((t, i) => (done.has(i) ? { ...t, done: true } : t)),
      ...body.newThreads.map((text) => ({ done: false, text, tag: undefined })),
    ]
    await appendRecap(ctx.dir, body.recap)
    await appendLog(ctx.dir, 'Session ended')
    await atomicWriteFile(join(ctx.dir, 'threads.md'), serializeThreads(updated))
    ctx.invalidate()
    res.status(204).end()
  }))

  return r
}
```

- [ ] **Step 5: Run tests**

Run: `npm test -- httpCombat httpSession`
Expected: PASS (6 tests).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: combat + session API routes with persistence and AI recap"
```

---

### Task 12: AI routes, SSE & file watcher

**Files:**
- Modify: `src/http/routes/ai.ts`, `src/http/sse.ts` (replace placeholders)
- Create: `src/campaign/watcher.ts`, `tests/httpAi.test.ts`, `tests/watcher.test.ts`

**Interfaces:**
- Consumes: `generate`, `buildContext`, `GenerateRequestSchema`, `GenerateError` (Task 9), `ClaudeError` (Task 8), `saveGeneratedNpc`/`saveGeneratedEncounter` (Task 9), `readLogTail` (Task 5), `NpcGenSchema`/`EncounterGenSchema` (Task 9), `mergeMonsters` (Task 6).
- Produces:
  - `POST /api/ai/generate` body `{ type, hint?, scene? }` → `{ result }`; 502 `{ error }` on AI failure.
  - `POST /api/ai/save` body `{ type: 'npc', data: NpcGen }` or `{ type: 'encounter', adventure: string, data: EncounterGen }` → `{ file }`; logs the save to the session journal; invalidates the campaign cache.
  - `sseHandler(bus: EventEmitter): RequestHandler` — `text/event-stream`; emits `event: changed` on every bus `changed` event; 25s heartbeat comments; cleans up on close.
  - `watchCampaign(dir: string, onChange: () => void): FSWatcher` — chokidar, `ignoreInitial`, dotfiles ignored, 200ms debounce.

- [ ] **Step 1: Write failing tests**

`tests/httpAi.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest'
import request from 'supertest'
import type { Express } from 'express'
import { createApp } from '../src/http/app.js'
import { createCtx } from '../src/http/ctx.js'
import { loadSrd } from '../src/srd/index.js'
import { tempCampaign } from './helpers/tempCampaign.js'

let app: Express
beforeEach(async () => {
  const ctx = createCtx({
    dir: tempCampaign(),
    srd: await loadSrd('fixtures/mini-srd'),
    claude: { binary: 'fixtures/fake-claude/claude-ok', model: 'sonnet', timeoutMs: 5000 },
    claudeStatus: { ok: true, version: 'fake' },
  })
  app = createApp(ctx)
})

describe('ai routes', () => {
  it('generates a typed result', async () => {
    process.env.FAKE_RESULT = JSON.stringify({ name: 'Yeska', role: 'candlemaker', voice: 'whispers', wants: 'safety' })
    const res = await request(app).post('/api/ai/generate')
      .send({ type: 'npc', hint: 'nervous', scene: 'the cellar' }).expect(200)
    expect(res.body.result.name).toBe('Yeska')
    delete process.env.FAKE_RESULT
  })

  it('maps AI failure to 502', async () => {
    process.env.FAKE_RESULT = 'garbage'
    await request(app).post('/api/ai/generate').send({ type: 'npc' }).expect(502)
    delete process.env.FAKE_RESULT
  })

  it('saves a generated npc and logs it', async () => {
    const res = await request(app).post('/api/ai/save')
      .send({ type: 'npc', data: { name: 'Yeska', role: 'candlemaker', voice: 'whispers', wants: 'safety' } })
      .expect(200)
    expect(res.body.file).toBe('npcs/yeska.md')
    const npcs = (await request(app).get('/api/npcs').expect(200)).body.npcs
    expect(npcs.some((n: { slug: string }) => n.slug === 'yeska')).toBe(true)
    const today = (await request(app).get('/api/session/today').expect(200)).body.lines
    expect(today.at(-1)).toContain('Saved improvised npc: Yeska')
  })
})
```

`tests/watcher.test.ts`:
```ts
import { describe, it, expect } from 'vitest'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { watchCampaign } from '../src/campaign/watcher.js'
import { tempCampaign } from './helpers/tempCampaign.js'

describe('watchCampaign', () => {
  it('fires a debounced onChange when a campaign file changes', async () => {
    const dir = tempCampaign()
    let fired = 0
    const watcher = watchCampaign(dir, () => fired++)
    await new Promise((r) => setTimeout(r, 300)) // let chokidar settle
    await writeFile(join(dir, 'threads.md'), '- [ ] New thread\n')
    await new Promise((r) => setTimeout(r, 600))
    expect(fired).toBe(1)
    await watcher.close()
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- httpAi watcher`
Expected: FAIL.

- [ ] **Step 3: Implement**

`src/http/routes/ai.ts`:
```ts
import { Router } from 'express'
import { z } from 'zod'
import { ClaudeError } from '../../ai/claude.js'
import { buildContext, generate, GenerateError, GenerateRequestSchema } from '../../ai/generate.js'
import { saveGeneratedEncounter, saveGeneratedNpc } from '../../ai/save.js'
import { EncounterGenSchema, NpcGenSchema } from '../../schemas/generated.js'
import { appendLog, readLogTail } from '../../session/log.js'
import { mergeMonsters } from '../../srd/index.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

const SaveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('npc'), data: NpcGenSchema }),
  z.object({ type: z.literal('encounter'), adventure: z.string().min(1), data: EncounterGenSchema }),
])

export function aiRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.post('/api/ai/generate', h(async (req, res) => {
    const parsed = GenerateRequestSchema.parse(req.body)
    const c = await ctx.getCampaign()
    const context = buildContext(c, await readLogTail(ctx.dir), parsed.scene)
    const monsterSlugs = parsed.type === 'encounter'
      ? mergeMonsters(ctx.srd.monsters, c.homebrew).map((m) => m.slug)
      : undefined
    try {
      res.json({ result: await generate(parsed, context, ctx.claude, monsterSlugs) })
    } catch (e) {
      if (e instanceof ClaudeError || e instanceof GenerateError) {
        res.status(502).json({ error: e.message })
        return
      }
      throw e
    }
  }))

  r.post('/api/ai/save', h(async (req, res) => {
    const body = SaveSchema.parse(req.body)
    const file = body.type === 'npc'
      ? await saveGeneratedNpc(ctx.dir, body.data)
      : await saveGeneratedEncounter(ctx.dir, body.adventure, body.data)
    await appendLog(ctx.dir, `Saved improvised ${body.type}: ${body.data.name}`)
    ctx.invalidate()
    res.json({ file })
  }))

  return r
}
```

`src/http/sse.ts`:
```ts
import type { EventEmitter } from 'node:events'
import type { Request, RequestHandler, Response } from 'express'

export function sseHandler(bus: EventEmitter): RequestHandler {
  return (req: Request, res: Response) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    })
    res.write('retry: 2000\n\n')
    const send = () => res.write('event: changed\ndata: {}\n\n')
    bus.on('changed', send)
    const heartbeat = setInterval(() => res.write(': hb\n\n'), 25000)
    req.on('close', () => {
      bus.off('changed', send)
      clearInterval(heartbeat)
    })
  }
}
```

`src/campaign/watcher.ts`:
```ts
import { watch, type FSWatcher } from 'chokidar'

export function watchCampaign(dir: string, onChange: () => void): FSWatcher {
  const watcher = watch(dir, { ignoreInitial: true, ignored: /(^|[\\/])\./ })
  let timer: NodeJS.Timeout | null = null
  const fire = () => {
    if (timer) clearTimeout(timer)
    timer = setTimeout(onChange, 200)
  }
  watcher.on('add', fire).on('change', fire).on('unlink', fire)
  return watcher
}
```

- [ ] **Step 4: Run tests**

Run: `npm test -- httpAi watcher`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: AI generate/save routes, SSE live-reload, campaign watcher"
```

---

### Task 13: CLI — serve & validate

**Files:**
- Create: `src/index.ts`, `src/validate.ts`, `tests/validate.test.ts`

**Interfaces:**
- Consumes: everything above.
- Produces:
  - `dm-cockpit serve --campaign <dir> [--port 7777] [--ai-model sonnet] [--claude-bin claude] [--srd-dir <dir>]` — binds `127.0.0.1`, wires watcher → `invalidate()` + `bus.emit('changed')`, prints URL + AI status banner.
  - `dm-cockpit validate --campaign <dir> [--srd-dir <dir>]` — loader problems + referential checks (encounter monster refs exist in SRD∪homebrew; NPC `location` refs exist; NPC `statblock` refs exist); exit 0 clean / 1 problems / 2 usage error.
  - `runValidate(dir: string, srdDir: string): Promise<number>` (exported for tests).

- [ ] **Step 1: Write failing tests**

`tests/validate.test.ts`:
```ts
import { describe, it, expect, vi } from 'vitest'
import { runValidate } from '../src/validate.js'

describe('runValidate', () => {
  it('returns 0 for the clean fixture', async () => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    expect(await runValidate('fixtures/test-campaign', 'fixtures/mini-srd')).toBe(0)
  })

  it('returns 1 and reports broken files + bad refs', async () => {
    const errors: string[] = []
    vi.spyOn(console, 'error').mockImplementation((m: string) => errors.push(m))
    expect(await runValidate('fixtures/broken-campaign', 'fixtures/mini-srd')).toBe(1)
    expect(errors.join('\n')).toContain('npcs/broken.md')
  })
})
```

- [ ] **Step 2: Run to verify failure**

Run: `npm test -- validate`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement validate + CLI entry**

`src/validate.ts`:
```ts
import { loadCampaign, type Problem } from './campaign/loader.js'
import { loadSrd, mergeMonsters } from './srd/index.js'

export async function runValidate(dir: string, srdDir: string): Promise<number> {
  const [campaign, srd] = await Promise.all([loadCampaign(dir), loadSrd(srdDir)])
  const problems: Problem[] = [...campaign.problems]
  const monsterSlugs = new Set(mergeMonsters(srd.monsters, campaign.homebrew).map((m) => m.slug))
  const locationSlugs = new Set(campaign.locations.map((l) => l.slug))

  for (const adv of campaign.adventures) {
    for (const enc of adv.encounters) {
      for (const m of enc.monsters) {
        if (!monsterSlugs.has(m.ref)) {
          problems.push({
            file: `adventures/${adv.slug}/encounters.yaml`,
            message: `unknown monster ref "${m.ref}" in encounter "${enc.slug}"`,
          })
        }
      }
    }
  }
  for (const npc of campaign.npcs) {
    if (npc.location && !locationSlugs.has(npc.location)) {
      problems.push({ file: `npcs/${npc.slug}.md`, message: `unknown location "${npc.location}"` })
    }
    if (npc.statblock && !monsterSlugs.has(npc.statblock)) {
      problems.push({ file: `npcs/${npc.slug}.md`, message: `unknown statblock "${npc.statblock}"` })
    }
  }

  if (problems.length === 0) {
    console.log(`✓ ${dir}: campaign is valid`)
    return 0
  }
  for (const p of problems) console.error(`✗ ${p.file}: ${p.message}`)
  return 1
}
```

`src/index.ts`:
```ts
#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkClaude } from './ai/claude.js'
import { watchCampaign } from './campaign/watcher.js'
import { createApp } from './http/app.js'
import { createCtx } from './http/ctx.js'
import { loadSrd } from './srd/index.js'
import { runValidate } from './validate.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    campaign: { type: 'string' },
    port: { type: 'string', default: '7777' },
    'ai-model': { type: 'string', default: 'sonnet' },
    'claude-bin': { type: 'string', default: 'claude' },
    'srd-dir': { type: 'string' },
  },
})

const command = positionals[0] ?? 'serve'
if (!values.campaign) {
  console.error('usage: dm-cockpit [serve|validate] --campaign <dir>')
  process.exit(2)
}
const dir = resolve(values.campaign)
const srdDir = values['srd-dir']
  ? resolve(values['srd-dir'])
  : join(dirname(fileURLToPath(import.meta.url)), '../data/srd')

if (command === 'validate') {
  process.exit(await runValidate(dir, srdDir))
} else if (command === 'serve') {
  const srd = await loadSrd(srdDir)
  const claudeStatus = await checkClaude(values['claude-bin'])
  const ctx = createCtx({
    dir,
    srd,
    claude: { binary: values['claude-bin'], model: values['ai-model'], timeoutMs: 60000 },
    claudeStatus,
  })
  watchCampaign(dir, () => {
    ctx.invalidate()
    ctx.bus.emit('changed')
  })
  const port = Number(values.port)
  createApp(ctx).listen(port, '127.0.0.1', () => {
    console.log(`dm-cockpit serving ${dir}`)
    console.log(`  http://127.0.0.1:${port}`)
    console.log(claudeStatus.ok
      ? `  AI ready (${claudeStatus.version}, model: ${values['ai-model']})`
      : '  ⚠ claude CLI not found or not logged in — AI features disabled')
  })
} else {
  console.error(`unknown command: ${command}`)
  process.exit(2)
}
```

- [ ] **Step 4: Run tests + whole suite + typecheck**

Run: `npm test && npx tsc -p tsconfig.json --noEmit`
Expected: all tests PASS, no type errors.

- [ ] **Step 5: Manual serve smoke test**

Run (background): `npx tsx src/index.ts serve --campaign fixtures/test-campaign --srd-dir data/srd`
Then: `curl -s http://127.0.0.1:7777/api/status`
Expected: JSON with `"campaign":"Test Campaign"`; the AI field reflects whether `claude` is installed. Also verify `curl -s --max-time 2 http://<LAN-IP>:7777/api/status` from another interface fails (localhost-only). Stop the server.

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat: dm-cockpit CLI with serve and validate commands"
```

---

### Task 14: UI scaffold — Vite/React/Tailwind, API client, SSE hook, top bar

UI tasks have no automated test suite (per spec §8); each ends with a manual verification checklist run against the fixture campaign.

**Files:**
- Create: `ui/package.json`, `ui/vite.config.ts`, `ui/tsconfig.json`, `ui/index.html`, `ui/src/main.tsx`, `ui/src/index.css`, `ui/src/types.ts`, `ui/src/api.ts`, `ui/src/useSse.ts`, `ui/src/App.tsx`, `ui/src/components/TopBar.tsx`

**Interfaces:**
- Consumes: the full HTTP API (Tasks 10–12).
- Produces:
  - `ui/src/types.ts` — TS mirrors of every API payload (`CampaignInfo`, `AdventureSummary`, `Adventure`, `Scene`, `Encounter`, `Npc`, `Location`, `Thread`, `Monster`, `Spell`, `Condition`, `Combatant`, `CombatState`, `Status`, `RecapProposal`).
  - `api` object — one typed method per endpoint (listed in the code below); every later component calls ONLY through it.
  - `useSse(onChanged: () => void): void` — subscribes to `/api/events`, calls back on `changed`.
  - `App` — three-column layout shell; owns shared state: `status`, `campaign`, `adventures`, `combat`, `tab`, `open`, and `refresh()`.

- [ ] **Step 1: Write the UI package config**

`ui/package.json`:
```json
{
  "name": "dm-cockpit-ui",
  "private": true,
  "type": "module",
  "scripts": { "dev": "vite", "build": "vite build" },
  "dependencies": {
    "marked": "^12.0.0",
    "react": "^18.3.0",
    "react-dom": "^18.3.0"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.5.0",
    "vite": "^6.0.0"
  }
}
```

`ui/vite.config.ts`:
```ts
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: { '/api': 'http://127.0.0.1:7777' } },
})
```

`ui/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "noEmit": true,
    "skipLibCheck": true
  },
  "include": ["src"]
}
```

`ui/index.html`:
```html
<!doctype html>
<html lang="en" class="h-full">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>DM Cockpit</title>
  </head>
  <body class="h-full">
    <div id="root" class="h-full"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 2: Write css, types, api client, SSE hook**

`ui/src/index.css`:
```css
@import "tailwindcss";

/* rendered outline markdown */
.scene-md { max-width: 65ch; }
.scene-md h1 { display: none; }
.scene-md p { margin: 0 0 0.75rem; }
.scene-md blockquote {
  border: 1px solid #8a734a;
  background: #241f16;
  color: #e6d9ae;
  font-style: italic;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  margin: 0 0 0.75rem;
}
.scene-md blockquote p { margin: 0; }
```

`ui/src/types.ts`:
```ts
export interface PartyMember {
  player: string; character: string; class: string; level: number
  ac: number; maxHp: number; passivePerception: number
}
export interface CharacterState { hp: number; conditions: string[]; inventoryNotes?: string }
export interface CampaignInfo {
  meta: { name: string; system: string; party: PartyMember[] }
  partyState: Record<string, CharacterState>
}
export interface Scene { id: string; title: string }
export interface AdventureSummary { slug: string; title: string; scenes: Scene[] }
export interface Encounter {
  slug: string; name: string; scene?: string
  monsters: { ref: string; count: number }[]; notes?: string
}
export interface Adventure extends AdventureSummary { outline: string; encounters: Encounter[] }
export interface Npc {
  slug: string; name: string; role?: string; location?: string; status: string
  statblock?: string; improvised: boolean; tags: string[]; body: string
}
export interface Location { slug: string; name: string; region?: string; tags: string[]; body: string }
export interface Thread { done: boolean; text: string; tag?: string }
export interface Named { name: string; desc: string }
export interface Monster {
  slug: string; name: string; size: string; type: string; alignment?: string
  ac: number; acNote?: string; hp: number; hitDice?: string; speed: string
  abilities: { str: number; dex: number; con: number; int: number; wis: number; cha: number }
  saves?: string; skills?: string; vulnerabilities?: string; resistances?: string
  immunities?: string; conditionImmunities?: string; senses?: string; languages?: string
  cr: string; traits: Named[]; actions: Named[]; reactions: Named[]; legendaryActions: Named[]
}
export interface Spell {
  slug: string; name: string; level: number; school: string; castingTime: string
  range: string; components: string; duration: string; desc: string
}
export interface Condition { slug: string; name: string; desc: string }
export interface Combatant {
  id: string; name: string; side: 'pc' | 'foe'; initiative: number
  hp: number; maxHp: number; ac: number; conditions: string[]; monsterRef?: string
}
export interface CombatState { encounterName: string; round: number; turnIndex: number; combatants: Combatant[] }
export interface Status { campaign: string; ai: { ok: boolean; version: string | null; model: string }; problems: number }
export interface RecapProposal { recap: string; completedThreads: number[]; newThreads: string[] }
export type GenerateType = 'npc' | 'encounter' | 'loot' | 'names' | 'ruling' | 'improv'
```

`ui/src/api.ts`:
```ts
import type {
  Adventure, AdventureSummary, CampaignInfo, CombatState, Condition, GenerateType,
  Location, Monster, Npc, RecapProposal, Spell, Status, Thread,
} from './types'

async function j<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init ? { ...init, headers: { 'Content-Type': 'application/json' } } : undefined)
  if (res.status === 204) return undefined as T
  const body: unknown = await res.json()
  if (!res.ok) throw new Error((body as { error?: string }).error ?? res.statusText)
  return body as T
}
const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })
const patch = (body: unknown) => ({ method: 'PATCH', body: JSON.stringify(body) })

export const api = {
  status: () => j<Status>('/api/status'),
  campaign: () => j<CampaignInfo>('/api/campaign'),
  adventures: () => j<{ adventures: AdventureSummary[] }>('/api/adventures'),
  adventure: (slug: string) => j<{ adventure: Adventure }>(`/api/adventures/${slug}`),
  npcs: () => j<{ npcs: Npc[] }>('/api/npcs'),
  locations: () => j<{ locations: Location[] }>('/api/locations'),
  threads: () => j<{ threads: Thread[] }>('/api/threads'),
  toggleThread: (index: number, done: boolean) => j<{ threads: Thread[] }>('/api/threads', patch({ index, done })),
  rules: {
    monsters: (q: string) => j<{ monsters: Monster[] }>(`/api/rules/monsters?q=${encodeURIComponent(q)}`),
    spells: (q: string) => j<{ spells: Spell[] }>(`/api/rules/spells?q=${encodeURIComponent(q)}`),
    conditions: (q: string) => j<{ conditions: Condition[] }>(`/api/rules/conditions?q=${encodeURIComponent(q)}`),
  },
  combat: () => j<{ combat: CombatState | null }>('/api/combat'),
  startCombat: (payload: {
    encounter?: { adventure: string; slug: string }
    adhoc?: { name: string; monsters: { ref: string; count: number }[] }
    initiative?: Record<string, number>
  }) => j<{ combat: CombatState }>('/api/combat/start', post(payload)),
  patchCombat: (payload: Record<string, unknown>) => j<{ combat: CombatState }>('/api/combat', patch(payload)),
  endCombat: () => j<{ summary: string }>('/api/combat/end', post({})),
  session: {
    start: () => j<{ file: string; created: boolean }>('/api/session/start', post({})),
    log: (text: string) => j<void>('/api/session/log', post({ text })),
    today: () => j<{ lines: string[] }>('/api/session/today'),
    end: () => j<RecapProposal>('/api/session/end', post({})),
    confirm: (proposal: RecapProposal) => j<void>('/api/session/end/confirm', post(proposal)),
  },
  aiGenerate: (payload: { type: GenerateType; hint?: string; scene?: string }) =>
    j<{ result: unknown }>('/api/ai/generate', post(payload)),
  aiSave: (payload: { type: 'npc'; data: unknown } | { type: 'encounter'; adventure: string; data: unknown }) =>
    j<{ file: string }>('/api/ai/save', post(payload)),
}
```

`ui/src/useSse.ts`:
```ts
import { useEffect, useRef } from 'react'

export function useSse(onChanged: () => void): void {
  const cb = useRef(onChanged)
  cb.current = onChanged
  useEffect(() => {
    const es = new EventSource('/api/events')
    const handler = () => cb.current()
    es.addEventListener('changed', handler)
    return () => es.close()
  }, [])
}
```

- [ ] **Step 3: Write the app shell and top bar**

`ui/src/main.tsx`:
```tsx
import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
```

`ui/src/App.tsx` (shell version — Tasks 15–17 fill the three panels):
```tsx
import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import type { AdventureSummary, CampaignInfo, CombatState, Status } from './types'
import { TopBar } from './components/TopBar'
import { useSse } from './useSse'

export type Tab = 'scenes' | 'npcs' | 'locations' | 'threads' | 'party'
export type OpenRef =
  | { kind: 'scene'; adventure: string; scene: string }
  | { kind: 'npc'; slug: string }
  | { kind: 'location'; slug: string }
  | null

export default function App() {
  const [status, setStatus] = useState<Status | null>(null)
  const [campaign, setCampaign] = useState<CampaignInfo | null>(null)
  const [adventures, setAdventures] = useState<AdventureSummary[]>([])
  const [combat, setCombat] = useState<CombatState | null>(null)
  const [tab, setTab] = useState<Tab>('scenes')
  const [open, setOpen] = useState<OpenRef>(null)

  const refresh = useCallback(async () => {
    const [s, c, a, cb] = await Promise.all([api.status(), api.campaign(), api.adventures(), api.combat()])
    setStatus(s)
    setCampaign(c)
    setAdventures(a.adventures)
    setCombat(cb.combat)
  }, [])

  useEffect(() => {
    refresh().catch(console.error)
  }, [refresh])
  useSse(() => {
    refresh().catch(console.error)
  })

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-200 text-sm">
      <TopBar status={status} />
      <div className="flex min-h-0 flex-1">
        <nav className="w-60 shrink-0 border-r border-zinc-800 bg-zinc-900/60 overflow-y-auto">
          {/* Task 15: <Navigator …/> */}
        </nav>
        <main className="min-w-0 flex-1 overflow-y-auto p-6">
          {/* Task 15/16: <Stage …/> */}
          {campaign && <p className="text-zinc-500">Pick something in the navigator.</p>}
        </main>
        <aside className="w-80 shrink-0 border-l border-zinc-800 bg-zinc-900/60 overflow-y-auto p-3 flex flex-col gap-3">
          {/* Task 17: <Toolbelt …/> */}
        </aside>
      </div>
    </div>
  )
}
```

`ui/src/components/TopBar.tsx`:
```tsx
import type { Status } from '../types'

export function TopBar({ status }: { status: Status | null }) {
  return (
    <header className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900 px-4 py-2">
      <h1 className="font-serif text-base font-semibold">
        <span className="text-amber-400">⸸</span> {status?.campaign ?? '…'}
      </h1>
      <span className="ml-auto flex items-center gap-2 text-xs text-zinc-400">
        {status && status.problems > 0 && (
          <span className="rounded-full border border-red-800 px-2 py-0.5 text-red-300">
            {status.problems} file problem{status.problems > 1 ? 's' : ''}
          </span>
        )}
        <span className="rounded-full border border-zinc-700 px-2 py-0.5">
          {status?.ai.ok ? `AI ready · ${status.ai.model}` : 'AI unavailable — check claude CLI login'}
        </span>
      </span>
    </header>
  )
}
```

- [ ] **Step 4: Install & run**

```bash
cd ui && npm install && cd ..
npx tsx src/index.ts serve --campaign fixtures/test-campaign &   # terminal 1
cd ui && npm run dev                                             # terminal 2
```
Open `http://localhost:5173`.
Expected: dark shell, top bar shows **Test Campaign** and an AI status chip. `npx tsc -p ui/tsconfig.json --noEmit` passes.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat(ui): vite/react/tailwind scaffold, api client, sse hook, top bar"
```

---

### Task 15: UI navigator & content stage

**Files:**
- Create: `ui/src/lib/scenes.ts`, `ui/src/components/Navigator.tsx`, `ui/src/components/Stage.tsx`, `ui/src/components/SceneView.tsx`, `ui/src/components/NpcCard.tsx`, `ui/src/components/LocationCard.tsx`
- Modify: `ui/src/App.tsx` (wire Navigator + Stage; add npcs/locations/threads state)

**Interfaces:**
- Consumes: `api`, types, `Tab`/`OpenRef` from App.
- Produces:
  - `sceneSection(outline: string, sceneId: string): string` — extracts one `## ` section's markdown (heading included) using the same slug rule as the server.
  - `<Navigator tab tabs onTab adventures npcs locations threads party partyState open onOpen onToggleThread />`
  - `<Stage open combat …/>` — dispatches to scene/npc/location views (combat handled in Task 16).
  - `<SceneView adventure sceneId onStartCombat />` — renders the scene markdown (blockquotes styled as read-aloud) + encounter cards (`Start combat` buttons) for encounters whose `scene` matches.

- [ ] **Step 1: Implement scene extraction**

`ui/src/lib/scenes.ts`:
```ts
// mirrors the server's slugify (src/lib/fsx.ts) — keep in sync
export function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
}

export function sceneSection(outline: string, sceneId: string): string {
  const lines = outline.split('\n')
  const out: string[] = []
  let inSection = false
  for (const line of lines) {
    if (line.startsWith('## ')) {
      if (inSection) break
      inSection = slugify(line.slice(3).trim()) === sceneId
    }
    if (inSection) out.push(line)
  }
  return out.join('\n')
}
```

- [ ] **Step 2: Implement Navigator**

`ui/src/components/Navigator.tsx`:
```tsx
import type { Tab, OpenRef } from '../App'
import type { AdventureSummary, CampaignInfo, Location, Npc, Thread } from '../types'

const TABS: { id: Tab; label: string }[] = [
  { id: 'scenes', label: 'Scenes' },
  { id: 'npcs', label: 'NPCs' },
  { id: 'locations', label: 'Places' },
  { id: 'threads', label: 'Threads' },
  { id: 'party', label: 'Party' },
]

const itemCls = (active: boolean) =>
  `block w-full rounded px-2 py-1.5 text-left hover:bg-zinc-800 ${active ? 'bg-zinc-800 text-amber-300' : 'text-zinc-300'}`

export function Navigator(props: {
  tab: Tab
  onTab: (t: Tab) => void
  adventures: AdventureSummary[]
  npcs: Npc[]
  locations: Location[]
  threads: Thread[]
  campaign: CampaignInfo | null
  open: OpenRef
  onOpen: (o: OpenRef) => void
  onToggleThread: (index: number, done: boolean) => void
}) {
  const { tab, open } = props
  return (
    <div>
      <div className="flex border-b border-zinc-800 text-xs">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => props.onTab(t.id)}
            className={`flex-1 py-2 ${tab === t.id ? 'border-b-2 border-amber-400 text-amber-300' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="p-2">
        {tab === 'scenes' &&
          props.adventures.map((a) => (
            <div key={a.slug} className="mb-3">
              <p className="px-2 pb-1 text-[11px] uppercase tracking-wider text-zinc-500">{a.title}</p>
              {a.scenes.map((s) => (
                <button
                  key={s.id}
                  className={itemCls(open?.kind === 'scene' && open.scene === s.id)}
                  onClick={() => props.onOpen({ kind: 'scene', adventure: a.slug, scene: s.id })}
                >
                  {s.title}
                </button>
              ))}
            </div>
          ))}
        {tab === 'npcs' &&
          props.npcs.map((n) => (
            <button
              key={n.slug}
              className={itemCls(open?.kind === 'npc' && open.slug === n.slug)}
              onClick={() => props.onOpen({ kind: 'npc', slug: n.slug })}
            >
              {n.name}
              <span className="block text-xs text-zinc-500">
                {n.role ?? 'npc'}{n.improvised ? ' · improvised' : ''}
              </span>
            </button>
          ))}
        {tab === 'locations' &&
          props.locations.map((l) => (
            <button
              key={l.slug}
              className={itemCls(open?.kind === 'location' && open.slug === l.slug)}
              onClick={() => props.onOpen({ kind: 'location', slug: l.slug })}
            >
              {l.name}
              {l.region && <span className="block text-xs text-zinc-500">{l.region}</span>}
            </button>
          ))}
        {tab === 'threads' &&
          props.threads.map((t, i) => (
            <button key={i} className={itemCls(false)} onClick={() => props.onToggleThread(i, !t.done)}>
              <span className={t.done ? 'text-zinc-600 line-through' : ''}>
                {t.done ? '☑' : '☐'} {t.text}
              </span>
              {t.tag && <span className="block text-xs text-zinc-600">#{t.tag}</span>}
            </button>
          ))}
        {tab === 'party' &&
          props.campaign?.meta.party.map((p) => {
            const st = props.campaign?.partyState[p.character]
            return (
              <div key={p.character} className="px-2 py-1.5">
                <p>
                  {p.character} <span className="text-zinc-500">({p.player})</span>
                </p>
                <p className="text-xs text-zinc-500">
                  {p.class} {p.level} · AC {p.ac} · PP {p.passivePerception} · HP {st?.hp ?? p.maxHp}/{p.maxHp}
                  {st && st.conditions.length > 0 && ` · ${st.conditions.join(', ')}`}
                </p>
              </div>
            )
          })}
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Implement stage + content views**

`ui/src/components/SceneView.tsx`:
```tsx
import { marked } from 'marked'
import type { Adventure } from '../types'
import { sceneSection } from '../lib/scenes'

export function SceneView(props: {
  adventure: Adventure
  sceneId: string
  combatActive: boolean
  onStartCombat: (encounterSlug: string) => void
}) {
  const md = sceneSection(props.adventure.outline, props.sceneId)
  const encounters = props.adventure.encounters.filter((e) => e.scene === props.sceneId)
  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">
        adventures / {props.adventure.slug} / outline.md
      </p>
      <div className="scene-md" dangerouslySetInnerHTML={{ __html: marked.parse(md) as string }} />
      {encounters.map((e) => (
        <div key={e.slug} className="mt-4 flex max-w-[65ch] items-center justify-between rounded border border-zinc-700 bg-zinc-900 p-3">
          <div>
            <p className="font-semibold">⚔ {e.name}</p>
            <p className="text-xs text-zinc-400">
              {e.monsters.map((m) => `${m.count} × ${m.ref}`).join(', ')}
              {e.notes ? ` — ${e.notes}` : ''}
            </p>
          </div>
          <button
            className="rounded bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            disabled={props.combatActive}
            onClick={() => props.onStartCombat(e.slug)}
          >
            {props.combatActive ? 'In combat' : 'Start combat'}
          </button>
        </div>
      ))}
    </div>
  )
}
```

`ui/src/components/NpcCard.tsx`:
```tsx
import { marked } from 'marked'
import type { Npc } from '../types'

export function NpcCard({ npc }: { npc: Npc }) {
  return (
    <div className="max-w-[65ch] rounded border border-zinc-800 bg-zinc-900 p-4">
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">npcs / {npc.slug}.md</p>
      <h2 className="font-serif text-xl font-semibold">{npc.name}</h2>
      <p className="mb-3 text-xs text-zinc-400">
        {npc.role ?? 'npc'} · {npc.status}
        {npc.location && ` · ${npc.location}`}
        {npc.improvised && ' · improvised'}
      </p>
      <div className="scene-md" dangerouslySetInnerHTML={{ __html: marked.parse(npc.body) as string }} />
    </div>
  )
}
```

`ui/src/components/LocationCard.tsx`:
```tsx
import { marked } from 'marked'
import type { Location } from '../types'

export function LocationCard({ location }: { location: Location }) {
  return (
    <div className="max-w-[65ch] rounded border border-zinc-800 bg-zinc-900 p-4">
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">locations / {location.slug}.md</p>
      <h2 className="font-serif text-xl font-semibold">{location.name}</h2>
      {location.region && <p className="mb-3 text-xs text-zinc-400">{location.region}</p>}
      <div className="scene-md" dangerouslySetInnerHTML={{ __html: marked.parse(location.body) as string }} />
    </div>
  )
}
```

`ui/src/components/Stage.tsx`:
```tsx
import type { OpenRef } from '../App'
import type { Adventure, CombatState, Location, Npc } from '../types'
import { SceneView } from './SceneView'
import { NpcCard } from './NpcCard'
import { LocationCard } from './LocationCard'
import { CombatTracker } from './CombatTracker'

export function Stage(props: {
  open: OpenRef
  adventureDetail: Adventure | null
  npcs: Npc[]
  locations: Location[]
  combat: CombatState | null
  onStartCombat: (encounterSlug: string) => void
  onCombatChanged: (c: CombatState | null) => void
}) {
  if (props.combat) {
    return <CombatTracker combat={props.combat} onChanged={props.onCombatChanged} />
  }
  const { open } = props
  if (open?.kind === 'scene' && props.adventureDetail) {
    return (
      <SceneView
        adventure={props.adventureDetail}
        sceneId={open.scene}
        combatActive={false}
        onStartCombat={props.onStartCombat}
      />
    )
  }
  if (open?.kind === 'npc') {
    const npc = props.npcs.find((n) => n.slug === open.slug)
    return npc ? <NpcCard npc={npc} /> : null
  }
  if (open?.kind === 'location') {
    const loc = props.locations.find((l) => l.slug === open.slug)
    return loc ? <LocationCard location={loc} /> : null
  }
  return <p className="text-zinc-500">Pick a scene, NPC, or place from the navigator.</p>
}
```

NOTE: `CombatTracker` arrives in Task 16 — for THIS task create a placeholder so it compiles:
`ui/src/components/CombatTracker.tsx` (placeholder):
```tsx
import type { CombatState } from '../types'

export function CombatTracker(props: { combat: CombatState; onChanged: (c: CombatState | null) => void }) {
  void props
  return <p className="text-zinc-500">Combat tracker arrives in Task 16.</p>
}
```

- [ ] **Step 4: Wire into App**

Modify `ui/src/App.tsx` — add state + handlers and replace the two placeholder panels:
```tsx
// add to imports:
import { Navigator } from './components/Navigator'
import { Stage } from './components/Stage'
import type { Adventure, Location, Npc, Thread } from './types'

// add inside App(), after existing state:
const [npcs, setNpcs] = useState<Npc[]>([])
const [locations, setLocations] = useState<Location[]>([])
const [threads, setThreads] = useState<Thread[]>([])
const [adventureDetail, setAdventureDetail] = useState<Adventure | null>(null)

// extend refresh(): fetch npcs/locations/threads too:
const refresh = useCallback(async () => {
  const [s, c, a, cb, n, l, t] = await Promise.all([
    api.status(), api.campaign(), api.adventures(), api.combat(),
    api.npcs(), api.locations(), api.threads(),
  ])
  setStatus(s); setCampaign(c); setAdventures(a.adventures); setCombat(cb.combat)
  setNpcs(n.npcs); setLocations(l.locations); setThreads(t.threads)
}, [])

// fetch the full adventure whenever a scene is opened:
useEffect(() => {
  if (open?.kind === 'scene') {
    api.adventure(open.adventure).then((r) => setAdventureDetail(r.adventure)).catch(console.error)
  }
}, [open, adventures])

// handlers:
const handleToggleThread = (index: number, done: boolean) =>
  api.toggleThread(index, done).then((r) => setThreads(r.threads)).catch(console.error)
const handleStartCombat = (encounterSlug: string) => {
  if (open?.kind !== 'scene') return
  api.startCombat({ encounter: { adventure: open.adventure, slug: encounterSlug } })
    .then((r) => setCombat(r.combat))
    .catch((e) => alert((e as Error).message))
}

// replace the <nav> placeholder content with:
<Navigator
  tab={tab} onTab={setTab}
  adventures={adventures} npcs={npcs} locations={locations} threads={threads}
  campaign={campaign} open={open} onOpen={setOpen}
  onToggleThread={handleToggleThread}
/>

// replace the <main> placeholder content with:
<Stage
  open={open} adventureDetail={adventureDetail} npcs={npcs} locations={locations}
  combat={combat} onStartCombat={handleStartCombat} onCombatChanged={setCombat}
/>
```

- [ ] **Step 5: Manual verification**

With server + vite dev running against the fixture campaign:
1. Scenes tab lists "The Goblin Cellar" with 2 scenes; opening Scene 1 renders the blockquote as a styled read-aloud box, DM text as plain prose.
2. Scene 2 shows the "Cellar Goblins" encounter card with a Start combat button (clicking it shows the Task-16 placeholder — fine for now).
3. NPCs tab → Mira opens her card (role/status line + body).
4. Places tab → Rusty Flagon renders.
5. Threads tab: clicking a thread toggles its checkbox AND the change survives a browser reload (persisted to `threads.md`).
6. Party tab shows both PCs with Tam at 12/17 HP, poisoned.
7. Edit `fixtures/test-campaign/npcs/mira-tavernkeep.md` in an editor while the app is open — the NPC list updates within ~1s (SSE). Revert the edit (`git checkout -- fixtures/`).

- [ ] **Step 6: Commit**

```bash
git add -A && git commit -m "feat(ui): navigator tabs and content stage (scenes, npcs, places, threads, party)"
```

---

### Task 16: UI combat tracker & stat block

**Files:**
- Modify: `ui/src/components/CombatTracker.tsx` (replace placeholder)
- Create: `ui/src/components/StatBlock.tsx`

**Interfaces:**
- Consumes: `api.patchCombat`, `api.endCombat`, `api.rules.monsters`, `Monster`, `CombatState`, `abilityMod` logic (computed inline: `Math.floor((score - 10) / 2)`).
- Produces: `<CombatTracker combat onChanged />` — full tracker; `<StatBlock monster />` — renders a 5e stat block.

- [ ] **Step 1: Implement StatBlock**

`ui/src/components/StatBlock.tsx`:
```tsx
import type { Monster, Named } from '../types'

const mod = (v: number) => {
  const m = Math.floor((v - 10) / 2)
  return `${v} (${m >= 0 ? '+' : ''}${m})`
}

function Block({ title, items }: { title?: string; items: Named[] }) {
  if (items.length === 0) return null
  return (
    <>
      {title && <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-amber-400">{title}</p>}
      {items.map((a) => (
        <p key={a.name} className="mt-1 text-zinc-300">
          <span className="font-semibold italic">{a.name}.</span> {a.desc}
        </p>
      ))}
    </>
  )
}

export function StatBlock({ monster: m }: { monster: Monster }) {
  const line = (label: string, v?: string) => (v ? <p><span className="font-semibold">{label}</span> {v}</p> : null)
  return (
    <div className="max-w-[52ch] rounded border border-amber-900/60 bg-[#1d1a14] p-4 text-[13px] leading-snug">
      <h3 className="font-serif text-lg font-semibold text-amber-400">{m.name}</h3>
      <p className="mb-2 text-xs italic text-zinc-400">
        {m.size} {m.type}{m.alignment ? `, ${m.alignment}` : ''} · CR {m.cr}
      </p>
      <p>
        <span className="font-semibold">AC</span> {m.ac}{m.acNote ? ` (${m.acNote})` : ''} ·{' '}
        <span className="font-semibold">HP</span> {m.hp}{m.hitDice ? ` (${m.hitDice})` : ''} ·{' '}
        <span className="font-semibold">Speed</span> {m.speed}
      </p>
      <div className="my-2 grid grid-cols-6 gap-1 text-center font-mono text-xs">
        {(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((k) => (
          <div key={k}>
            <p className="text-[10px] uppercase text-amber-400">{k}</p>
            <p>{mod(m.abilities[k])}</p>
          </div>
        ))}
      </div>
      {line('Saves', m.saves)}
      {line('Skills', m.skills)}
      {line('Vulnerable', m.vulnerabilities)}
      {line('Resistant', m.resistances)}
      {line('Immune', m.immunities)}
      {line('Condition immune', m.conditionImmunities)}
      {line('Senses', m.senses)}
      {line('Languages', m.languages)}
      <Block items={m.traits} />
      <Block title="Actions" items={m.actions} />
      <Block title="Reactions" items={m.reactions} />
      <Block title="Legendary actions" items={m.legendaryActions} />
    </div>
  )
}
```

- [ ] **Step 2: Implement CombatTracker**

`ui/src/components/CombatTracker.tsx`:
```tsx
import { useEffect, useState } from 'react'
import { api } from '../api'
import type { CombatState, Monster } from '../types'
import { StatBlock } from './StatBlock'

export function CombatTracker({ combat, onChanged }: {
  combat: CombatState
  onChanged: (c: CombatState | null) => void
}) {
  const [selected, setSelected] = useState<string | null>(combat.combatants[0]?.id ?? null)
  const [amount, setAmount] = useState(5)
  const [condition, setCondition] = useState('')
  const [initiative, setInitiative] = useState(10)
  const [statblock, setStatblock] = useState<Monster | null>(null)
  const [error, setError] = useState('')

  const sel = combat.combatants.find((c) => c.id === selected) ?? null

  useEffect(() => {
    if (!sel?.monsterRef) {
      setStatblock(null)
      return
    }
    api.rules.monsters(sel.name.replace(/ \d+$/, '')).then((r) => {
      setStatblock(r.monsters.find((m) => m.slug === sel.monsterRef) ?? null)
    }).catch(() => setStatblock(null))
  }, [sel?.monsterRef, sel?.name])

  const act = (payload: Record<string, unknown>) =>
    api.patchCombat(payload).then((r) => onChanged(r.combat)).catch((e) => setError((e as Error).message))

  const end = () =>
    api.endCombat().then(() => onChanged(null)).catch((e) => setError((e as Error).message))

  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">
        state / combat.json — persisted on every change
      </p>
      <div className="mb-3 flex items-center gap-3">
        <h2 className="font-serif text-xl font-semibold">⚔ {combat.encounterName}</h2>
        <span className="font-mono text-amber-400">ROUND {combat.round}</span>
        <button className="rounded border border-zinc-700 px-2 py-1 hover:border-amber-500" onClick={() => act({ action: 'next' })}>
          Next turn ⏵
        </button>
        <button className="rounded border border-red-900 px-2 py-1 text-red-300 hover:border-red-600" onClick={end}>
          End combat
        </button>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
      <div className="flex items-start gap-6">
        <div className="w-96 shrink-0">
          {combat.combatants.map((c, i) => {
            const pct = Math.max(0, (c.hp / c.maxHp) * 100)
            return (
              <button
                key={c.id}
                onClick={() => setSelected(c.id)}
                className={`mb-1.5 block w-full rounded border p-2 text-left ${
                  i === combat.turnIndex ? 'border-amber-500 bg-zinc-900' : 'border-zinc-800 bg-zinc-900/50'
                } ${c.id === selected ? 'ring-1 ring-violet-500' : ''} ${c.hp <= 0 ? 'opacity-40' : ''}`}
              >
                <div className="flex items-baseline gap-2">
                  <span className="w-6 text-center font-mono text-zinc-400">{c.initiative}</span>
                  <span className="font-semibold">{c.side === 'foe' ? '☠ ' : ''}{c.name}</span>
                  {c.conditions.map((x) => (
                    <span key={x} className="text-[10px] uppercase tracking-wide text-violet-300">{x}</span>
                  ))}
                  <span className="ml-auto font-mono text-xs text-zinc-400">AC {c.ac}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded bg-zinc-800">
                  <div className={`h-full ${pct < 35 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{c.hp <= 0 ? 'down' : `${c.hp} / ${c.maxHp}`}</p>
              </button>
            )
          })}
          {sel && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded border border-zinc-800 p-2 text-xs">
              <span className="w-full text-zinc-400">Selected: {sel.name}</span>
              <input type="number" className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 font-mono"
                value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="amount" />
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-red-500"
                onClick={() => act({ action: 'damage', id: sel.id, amount })}>Damage</button>
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-emerald-500"
                onClick={() => act({ action: 'heal', id: sel.id, amount })}>Heal</button>
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-zinc-500"
                onClick={() => act({ action: 'remove', id: sel.id })}>Remove</button>
              <input className="w-24 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5"
                placeholder="condition" value={condition} onChange={(e) => setCondition(e.target.value)} />
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-violet-500"
                onClick={() => condition && act({ action: 'condition-add', id: sel.id, condition })}>+ cond</button>
              <button className="rounded border border-zinc-700 px-2 py-0.5"
                onClick={() => condition && act({ action: 'condition-remove', id: sel.id, condition })}>− cond</button>
              <input type="number" className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 font-mono"
                value={initiative} onChange={(e) => setInitiative(Number(e.target.value))} aria-label="initiative" />
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-amber-500"
                onClick={() => act({ action: 'initiative', id: sel.id, value: initiative })}>Set init</button>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {statblock
            ? <StatBlock monster={statblock} />
            : <p className="text-zinc-500">{sel?.side === 'pc' ? `${sel.name} — player character` : 'Select a monster to see its stat block.'}</p>}
        </div>
      </div>
    </div>
  )
}
```

- [ ] **Step 3: Manual verification (including the crash-recovery success criterion)**

1. Open Scene 2 → Start combat. Tracker takes the stage: 2 PCs + 2 goblins sorted by initiative (PCs at 0 until set).
2. Select Brynn → Set init 15; select each goblin → set 12 and 5. Order re-sorts; active marker stays put.
3. Select Goblin 1 → Damage 7 → hp hits 0, row dims. Next turn skips it.
4. Selecting a goblin shows the full Goblin stat block (Nimble Escape, Scimitar) on the right.
5. Add condition "restrained" to Tam → violet chip appears.
6. **Kill the server (Ctrl-C), restart it, reload the browser** → the fight resumes at the same round/turn/HP (spec success criterion).
7. End combat → stage returns to the scene; Threads/today log contains the `Combat ended (…)` summary line (check via `curl -s http://127.0.0.1:7777/api/session/today`).

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat(ui): combat tracker with stat blocks, conditions, crash recovery"
```

---

### Task 17: UI toolbelt — AI panel, dice, rules search, session panel

**Files:**
- Create: `ui/src/lib/dice.ts`, `ui/src/components/Toolbelt.tsx`, `ui/src/components/AiPanel.tsx`, `ui/src/components/DicePanel.tsx`, `ui/src/components/RulesSearch.tsx`, `ui/src/components/SessionPanel.tsx`
- Modify: `ui/src/App.tsx` (mount Toolbelt; wire scene context)

**Interfaces:**
- Consumes: `api.aiGenerate`/`api.aiSave`/`api.session.*`/`api.rules.*`; `OpenRef`; adventure detail (for scene title context + current adventure slug for encounter saves).
- Produces: `<Toolbelt sceneContext adventureSlug onSaved />` composed of the four panels. `roll(sides: number): number` in `lib/dice.ts`.

- [ ] **Step 1: Implement dice + panels**

`ui/src/lib/dice.ts`:
```ts
export function roll(sides: number): number {
  return 1 + Math.floor(Math.random() * sides)
}
```

`ui/src/components/DicePanel.tsx`:
```tsx
import { useState } from 'react'
import { roll } from '../lib/dice'

const DICE = [20, 12, 10, 8, 6, 4]

export function DicePanel() {
  const [result, setResult] = useState<{ die: number; value: number } | null>(null)
  return (
    <div className="rounded border border-zinc-800 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Dice</p>
      <div className="grid grid-cols-6 gap-1.5">
        {DICE.map((d) => (
          <button key={d} className="rounded border border-zinc-700 py-1 font-mono text-xs hover:border-amber-500"
            onClick={() => setResult({ die: d, value: roll(d) })}>
            d{d}
          </button>
        ))}
      </div>
      <p className="mt-2 min-h-7 font-mono text-xl text-amber-400">
        {result && (
          <>
            {result.value}
            <span className="ml-2 text-xs text-zinc-500">
              d{result.die}{result.value === result.die ? ' — max!' : result.value === 1 && result.die === 20 ? ' — natural 1' : ''}
            </span>
          </>
        )}
      </p>
    </div>
  )
}
```

`ui/src/components/RulesSearch.tsx`:
```tsx
import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Condition, Spell } from '../types'

export function RulesSearch() {
  const [q, setQ] = useState('')
  const [conditions, setConditions] = useState<Condition[]>([])
  const [spells, setSpells] = useState<Spell[]>([])
  const [openSlug, setOpenSlug] = useState<string | null>(null)

  useEffect(() => {
    if (q.trim().length < 2) {
      setConditions([]); setSpells([]); return
    }
    const t = setTimeout(() => {
      Promise.all([api.rules.conditions(q), api.rules.spells(q)])
        .then(([c, s]) => { setConditions(c.conditions); setSpells(s.spells) })
        .catch(console.error)
    }, 200)
    return () => clearTimeout(t)
  }, [q])

  const hit = (slug: string, name: string, sub: string, desc: string) => (
    <div key={slug}>
      <button className="w-full rounded px-2 py-1 text-left hover:bg-zinc-800" onClick={() => setOpenSlug(openSlug === slug ? null : slug)}>
        {name} <span className="text-xs text-zinc-500">{sub}</span>
      </button>
      {openSlug === slug && <p className="whitespace-pre-wrap px-2 pb-2 text-xs text-zinc-400">{desc}</p>}
    </div>
  )

  return (
    <div className="rounded border border-zinc-800 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Rules (SRD)</p>
      <input className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1"
        placeholder="condition or spell… try “restr”" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-1">
        {conditions.map((c) => hit(c.slug, c.name, 'condition', c.desc))}
        {spells.map((s) => hit(s.slug, s.name, `spell · level ${s.level}`, `${s.castingTime} · ${s.range} · ${s.duration}\n\n${s.desc}`))}
      </div>
    </div>
  )
}
```

`ui/src/components/AiPanel.tsx`:
```tsx
import { useState } from 'react'
import { api } from '../api'
import type { GenerateType } from '../types'

const TYPES: { id: GenerateType; label: string }[] = [
  { id: 'npc', label: 'NPC' }, { id: 'encounter', label: 'Encounter' }, { id: 'loot', label: 'Loot' },
  { id: 'names', label: 'Names' }, { id: 'ruling', label: 'Ruling' }, { id: 'improv', label: 'Help…' },
]

type NpcResult = { name: string; role: string; voice: string; wants: string; knows?: string; secret?: string }
type EncResult = { name: string; monsters: { ref: string; count: number }[]; notes: string }

export function AiPanel({ sceneContext, adventureSlug, onSaved }: {
  sceneContext: string
  adventureSlug: string | null
  onSaved: () => void
}) {
  const [hint, setHint] = useState('')
  const [scene, setScene] = useState(sceneContext)
  const [busy, setBusy] = useState<GenerateType | null>(null)
  const [last, setLast] = useState<{ type: GenerateType; result: unknown } | null>(null)
  const [lastType, setLastType] = useState<GenerateType | null>(null) // survives errors, powers retry
  const [error, setError] = useState('')

  // keep the scene field in sync when the DM opens a different scene, unless they edited it
  const [autoScene, setAutoScene] = useState(sceneContext)
  if (sceneContext !== autoScene) {
    setAutoScene(sceneContext)
    if (scene === autoScene) setScene(sceneContext)
  }

  const run = (type: GenerateType) => {
    setBusy(type); setLastType(type); setError(''); setLast(null)
    api.aiGenerate({ type, hint: hint || undefined, scene: scene || undefined })
      .then((r) => setLast({ type, result: r.result }))
      .catch((e) => setError((e as Error).message))
      .finally(() => setBusy(null))
  }

  const save = () => {
    if (!last) return
    const payload = last.type === 'npc'
      ? { type: 'npc' as const, data: last.result }
      : last.type === 'encounter' && adventureSlug
        ? { type: 'encounter' as const, adventure: adventureSlug, data: last.result }
        : null
    if (!payload) return
    api.aiSave(payload).then(() => { setLast(null); onSaved() }).catch((e) => setError((e as Error).message))
  }

  const render = () => {
    if (!last) return null
    const r = last.result as Record<string, unknown>
    if (last.type === 'npc') {
      const n = last.result as NpcResult
      return (
        <>
          <p className="font-serif font-semibold text-amber-300">{n.name}</p>
          <p className="text-xs text-zinc-500">{n.role}</p>
          <p className="mt-1"><b>Voice:</b> {n.voice}</p>
          <p><b>Wants:</b> {n.wants}</p>
          {n.knows && <p><b>Knows:</b> {n.knows}</p>}
          {n.secret && <p><b>Secret:</b> {n.secret}</p>}
        </>
      )
    }
    if (last.type === 'encounter') {
      const e = last.result as EncResult
      return (
        <>
          <p className="font-serif font-semibold text-amber-300">{e.name}</p>
          <p className="text-xs text-zinc-400">{e.monsters.map((m) => `${m.count} × ${m.ref}`).join(', ')}</p>
          <p className="mt-1">{e.notes}</p>
        </>
      )
    }
    if (last.type === 'loot') {
      const items = r.items as { name: string; desc: string }[]
      return <>{items.map((i) => <p key={i.name}><b>{i.name}</b> — {i.desc}</p>)}</>
    }
    if (last.type === 'names') return <p>{(r.names as string[]).join(' · ')}</p>
    if (last.type === 'ruling') {
      return (
        <>
          <p>{r.ruling as string}</p>
          {typeof r.reference === 'string' && <p className="mt-1 text-xs text-zinc-500">{r.reference}</p>}
        </>
      )
    }
    return <p className="whitespace-pre-wrap">{r.answer as string}</p>
  }

  const savable = last && (last.type === 'npc' || (last.type === 'encounter' && adventureSlug))

  return (
    <div className="rounded border border-zinc-800 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">AI improv</p>
      <div className="grid grid-cols-3 gap-1.5">
        {TYPES.map((t) => (
          <button key={t.id} disabled={busy !== null}
            className="rounded border border-zinc-700 py-1.5 text-xs hover:border-amber-500 disabled:opacity-40"
            onClick={() => run(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <input className="mt-2 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
        placeholder="hint (optional): nervous fisherman, undead-themed…"
        value={hint} onChange={(e) => setHint(e.target.value)} />
      <input className="mt-1.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
        placeholder="where are we (auto-filled from the open scene)"
        value={scene} onChange={(e) => setScene(e.target.value)} />
      {busy && (
        <p className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400" />
          claude -p · generating {busy} with campaign context…
        </p>
      )}
      {error && (
        <p className="mt-2 text-xs text-red-400">
          {error} <button className="underline" onClick={() => lastType && run(lastType)}>retry</button>
        </p>
      )}
      {last && (
        <div className="mt-2 rounded border border-zinc-700 bg-zinc-900 p-2 text-[13px]">
          {render()}
          <div className="mt-2 flex gap-1.5">
            {savable && (
              <button className="rounded bg-amber-500 px-2 py-0.5 text-xs font-semibold text-zinc-950" onClick={save}>
                Save to campaign
              </button>
            )}
            <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs" onClick={() => run(last.type)}>Regenerate</button>
            <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs" onClick={() => setLast(null)}>Dismiss</button>
          </div>
        </div>
      )}
    </div>
  )
}
```

`ui/src/components/SessionPanel.tsx`:
```tsx
import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { RecapProposal } from '../types'

export function SessionPanel() {
  const [lines, setLines] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [proposal, setProposal] = useState<RecapProposal | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const reload = () => api.session.today().then((r) => setLines(r.lines)).catch(console.error)
  useEffect(() => {
    reload()
    const t = setInterval(reload, 5000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [lines])

  // "/" focuses the quick log from anywhere (except while typing elsewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(target.tagName)) {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const log = () => {
    const text = note.trim()
    if (!text) return
    setNote('')
    api.session.log(text).then(reload).catch(console.error)
  }

  const endSession = () => {
    setBusy(true); setError('')
    api.session.end().then(setProposal).catch((e) => setError((e as Error).message)).finally(() => setBusy(false))
  }

  const confirm = () => {
    if (!proposal) return
    api.session.confirm(proposal).then(() => { setProposal(null); reload() }).catch((e) => setError((e as Error).message))
  }

  return (
    <div className="rounded border border-zinc-800 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Session log</p>
        <span className="flex gap-1.5">
          <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs hover:border-amber-500"
            onClick={() => api.session.start().then(reload)}>Start</button>
          <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs hover:border-amber-500 disabled:opacity-40"
            disabled={busy} onClick={endSession}>{busy ? 'Recapping…' : 'End session'}</button>
        </span>
      </div>
      <div ref={listRef} className="max-h-40 overflow-y-auto text-xs text-zinc-400">
        {lines.map((l, i) => <p key={i}>{l.replace(/^- /, '')}</p>)}
        {lines.length === 0 && <p className="text-zinc-600">No session today — hit Start.</p>}
      </div>
      <div className="mt-2 flex gap-1.5">
        <input ref={inputRef} className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
          placeholder='quick note… (press "/" to focus)' value={note}
          onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && log()} />
        <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs" onClick={log}>Log</button>
      </div>
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
      {proposal && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/70 p-6">
          <div className="max-h-full w-[42rem] overflow-y-auto rounded border border-zinc-700 bg-zinc-900 p-5">
            <h3 className="mb-2 font-serif text-lg font-semibold text-amber-300">Session recap — review before writing</h3>
            <textarea className="h-40 w-full rounded border border-zinc-700 bg-zinc-950 p-2 text-sm"
              value={proposal.recap}
              onChange={(e) => setProposal({ ...proposal, recap: e.target.value })} />
            {proposal.completedThreads.length > 0 && (
              <p className="mt-2 text-xs text-zinc-400">Marks done: thread #{proposal.completedThreads.join(', #')}</p>
            )}
            {proposal.newThreads.length > 0 && (
              <p className="mt-1 text-xs text-zinc-400">New threads: {proposal.newThreads.join(' · ')}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button className="rounded bg-amber-500 px-3 py-1 text-sm font-semibold text-zinc-950" onClick={confirm}>
                Write to campaign
              </button>
              <button className="rounded border border-zinc-700 px-3 py-1 text-sm" onClick={() => setProposal(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
```

`ui/src/components/Toolbelt.tsx`:
```tsx
import { AiPanel } from './AiPanel'
import { DicePanel } from './DicePanel'
import { RulesSearch } from './RulesSearch'
import { SessionPanel } from './SessionPanel'

export function Toolbelt({ sceneContext, adventureSlug, onSaved }: {
  sceneContext: string
  adventureSlug: string | null
  onSaved: () => void
}) {
  return (
    <>
      <AiPanel sceneContext={sceneContext} adventureSlug={adventureSlug} onSaved={onSaved} />
      <DicePanel />
      <RulesSearch />
      <SessionPanel />
    </>
  )
}
```

- [ ] **Step 2: Mount in App**

In `ui/src/App.tsx`, replace the `<aside>` placeholder content with:
```tsx
<Toolbelt
  sceneContext={
    open?.kind === 'scene' && adventureDetail
      ? `${adventureDetail.title} — ${adventureDetail.scenes.find((s) => s.id === open.scene)?.title ?? ''}`
      : ''
  }
  adventureSlug={open?.kind === 'scene' ? open.adventure : null}
  onSaved={() => refresh().catch(console.error)}
/>
```
(and add `import { Toolbelt } from './components/Toolbelt'`).

- [ ] **Step 3: Manual verification**

Offline AI check first — restart the server with the fake binary:
```bash
FAKE_RESULT='{"name":"Yeska","role":"candlemaker","voice":"whispers","wants":"safety","knows":"the tunnel goes east","secret":"buys stolen wax"}' \
  npx tsx src/index.ts serve --campaign fixtures/test-campaign --claude-bin fixtures/fake-claude/claude-ok
```
1. Open Scene 2 → the AI panel's "where are we" field pre-fills with "The Goblin Cellar — Scene 2: The Cellar".
2. Press **NPC** → pulse indicator → Yeska card renders → **Save to campaign** → NPC appears in the NPCs tab within ~1s (SSE) and the session log shows "Saved improvised npc: Yeska".
3. Dice: every die returns values in range; d20 max shows "max!".
4. Rules: type "restr" → Restrained expands with the SRD text.
5. Quick log: press `/` anywhere, type "test note", Enter → line appears.
6. End session → recap modal shows (fake claude returns the NPC JSON — recap will 502 with the NPC-shaped FAKE_RESULT; restart with `FAKE_RESULT='{"recap":"A fine night.","completedThreads":[0],"newThreads":["Explore the tunnel"]}'` and repeat) → **Write to campaign** → `threads.md` first item checked, new thread appended, session file has a `## Recap` section.
7. If your real `claude` CLI is logged in: restart without `--claude-bin` and generate one real NPC with a hint; confirm it lands well under ~15s (spec success criterion).
8. Revert fixture changes: `git checkout -- fixtures/ && git clean -fd fixtures/`.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat(ui): toolbelt — AI improv panel, dice, SRD rules search, session log + recap flow"
```

---

### Task 18: dm-prep skill, README, production build & final E2E pass

**Files:**
- Create: `skill/dm-prep/SKILL.md`, `README.md`

**Interfaces:**
- Consumes: everything; the skill documents the formats from Tasks 3–4 and the `validate` command from Task 13.

- [ ] **Step 1: Write the skill**

`skill/dm-prep/SKILL.md`:
````markdown
---
name: dm-prep
description: Author and maintain campaign content for the DM Cockpit app (D&D 5e). Use whenever the user asks to prep a session, build or revise a one-shot/adventure, ingest a module PDF chapter, create NPCs/encounters/locations, brief them for the next session, or clean up after a session — anything that reads or writes files in a dm-cockpit campaign directory (a directory containing campaign.yaml).
---

# DM Prep — campaign authoring for DM Cockpit

The campaign directory is plain files; the DM Cockpit app renders them live (the DM may have it open — edits hot-reload). You are the authoring interface.

## Writer rules (hard)

- NEVER write anything under `state/` — that is the app's combat/party state.
- NEVER edit `sessions/*.md` except when explicitly asked to fix a recap.
- Slugs (filenames) are kebab-case. One NPC/location/monster per file.
- After ANY writing job, validate: `dm-cockpit validate --campaign <dir>` (or `npx tsx src/index.ts validate --campaign <dir>` from the app repo). Fix every reported problem before finishing.

## Formats

`campaign.yaml`:
```yaml
name: Curse of Strahd
system: dnd5e
party:
  - { player: Sara, character: Thorin, class: Fighter, level: 3, ac: 18, maxHp: 28, passivePerception: 12 }
```

NPC — `npcs/<slug>.md` (frontmatter + free body; `location` and `statblock` are slugs; `status` ∈ alive|dead|missing|unknown):
```markdown
---
name: Ireena Kolyana
role: burgomaster's daughter
location: village-of-barovia
status: alive
tags: [thread:escort-ireena]
---
Voice: steady, exhausted; refuses pity.

Wants: her father buried, then out of this village.
```

Location — `locations/<slug>.md`: frontmatter `name` (required), `region`, `tags`; body free markdown.

Adventure — `adventures/<slug>/outline.md`. `#` title once, `## ` per scene. **Blockquotes are read-aloud text**; everything else is DM notes:
```markdown
# Death House

## Scene 1: The Children on the Street

> Two children stand in the muddy street, staring at a tall brick house.

DM: they are illusions; Perception DC 15 after touching one.
```

Encounters — `adventures/<slug>/encounters.yaml`. `scene` links to a scene id = the `## ` title slugified (lowercase, non-alphanumerics → `-`):
```yaml
encounters:
  - slug: shadows-at-the-altar
    name: Shadows at the Altar
    scene: scene-4-the-cult-chamber
    monsters:
      - ref: shadow      # SRD slug or a homebrew slug from monsters/
        count: 3
    notes: Knee-deep water is difficult terrain; they focus the torch-bearer.
```

Homebrew monster — `monsters/<slug>.yaml` (same shape as the app's SRD entries; only non-SRD monsters go here):
```yaml
name: Lorghoth the Decayer
size: Large
type: plant
ac: 15
hp: 93
hitDice: 11d10+33
speed: 20 ft.
abilities: { str: 18, dex: 8, con: 16, int: 5, wis: 10, cha: 5 }
cr: "5"
traits:
  - name: False Appearance
    desc: While motionless, indistinguishable from a rotting mound.
actions:
  - name: Slam
    desc: "Melee Weapon Attack: +7 to hit, reach 5 ft. Hit: 13 (2d8 + 4) bludgeoning."
```

Threads — `threads.md`, one per line: `- [ ] text #optional-tag` (`[x]` when resolved).

## Jobs

**Ingest a module chapter.** Source PDFs live in `sources/`. Read the requested chapter (page-ranged reads). Produce: `adventures/<module>/<chapter>/outline.md` (scene per keyed location/beat, read-aloud as blockquotes, DM advice as notes), `encounters.yaml` (statted, using SRD refs where the monster is SRD; extract non-SRD stat blocks into `monsters/`), `npcs/` and `locations/` files, and merge the chapter's hooks into `threads.md`. Honor the DM's overrides ("my party already killed X"). Ask which chapter if ambiguous.

**Build a one-shot.** From a premise + the party in `campaign.yaml`: 3–5 scenes with read-aloud + DM notes, 2–3 encounters balanced to party level (sum monster XP vs the DMG medium-to-hard band for the party), 2–4 NPCs with voice/wants/secret, loot, and 1–2 threads for future pull.

**Create/revise content.** NPCs, locations, encounters on request. Balance encounters to the CURRENT party level; re-read `campaign.yaml` first.

**Session briefing.** Read the 2–3 most recent `sessions/*.md` + `threads.md` + relevant adventure outlines; summarize where things stand, open promises, and what to prep next. This job writes nothing.

**Post-session cleanup.** Polish NPCs tagged `improvised: true` (flesh out body, correct role/location, drop the tag if asked), reconcile `threads.md` with the latest recap.
````

- [ ] **Step 2: Install the skill & validate the fixture through it**

```bash
npm run skill:install
ls ~/.claude/skills/dm-prep/SKILL.md
npx tsx src/index.ts validate --campaign fixtures/test-campaign
```
Expected: skill file in place; validate prints `✓ … campaign is valid`.

- [ ] **Step 3: Write the README**

`README.md`:
```markdown
# DM Cockpit

Personal D&D 5e DM assistant: a local play-surface app + Claude Code as the
prep engine, over one plain-file campaign directory.

## Quickstart

```bash
npm install && (cd ui && npm install)
npm run build && (cd ui && npm run build)
node dist/index.js serve --campaign ~/dnd/my-campaign
# → http://127.0.0.1:7777
```

Dev mode: `npm run dev` (API on :7777) + `cd ui && npm run dev` (UI on :5173).

## Campaign directory

Create `~/dnd/my-campaign/campaign.yaml` (see `fixtures/test-campaign/` for a
complete example), then let the prep skill do the rest.

## Prep with Claude Code

```bash
npm run skill:install       # installs the dm-prep skill
cd ~/dnd/my-campaign
claude                      # "build me a one-shot for 4 level-3 players…"
```
Drop owned module PDFs into `sources/` and ask Claude Code to ingest a chapter.

## AI at the table

The app shells out to your logged-in `claude` CLI (subscription auth — no API
key). No `claude`? Everything except the AI buttons still works.
Useful flags: `--port`, `--ai-model sonnet|haiku`, `--claude-bin <path>`,
`--srd-dir <path>`.

## Checks

- `npm test` — server test suite
- `dm-cockpit validate --campaign <dir>` — campaign file validation
- Session data: content in markdown/YAML, live state in `state/*.json`
  (atomic writes; combat survives a crash).
```

- [ ] **Step 4: Production build + final E2E checklist (spec success criteria)**

```bash
npm run build && (cd ui && npm run build)
node dist/index.js serve --campaign fixtures/test-campaign
```
Against `http://127.0.0.1:7777` (no vite — the built SPA):
1. Full session flow: Start session → open scenes → start combat → damage/turns → end combat → quick log → improv NPC (fake or real claude) → save → End session → confirm recap. No console errors.
2. Combat crash-recovery criterion re-verified on the production build.
3. `dm-cockpit validate` exits 0 on the fixture, 1 on `fixtures/broken-campaign`.
4. `npm test` fully green; `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p ui/tsconfig.json --noEmit` clean.
5. Revert any fixture mutations: `git checkout -- fixtures/ && git clean -fd fixtures/`.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "docs: dm-prep skill, README, v1 complete"
```

---

## Post-plan notes for the executor

- **Order matters** up to Task 13 (each consumes the previous); Tasks 14–17 are strictly sequential (each edits `App.tsx`); Task 18 last.
- **The real `claude` CLI is NEVER invoked by tests** — only the fake binaries. If a fake-claude test hangs, check the executable bit (`chmod +x fixtures/fake-claude/claude-*`).
- **`data/srd/` requires network once** (Task 6 Step 7). If offline, defer that single step — everything else runs on `fixtures/mini-srd`; do NOT point the default server at mini-srd.
- **Fixture hygiene:** HTTP/UI tasks mutate campaigns — server tests already use `tempCampaign()`; manual UI verification runs against `fixtures/test-campaign` directly, so end each UI task with `git checkout -- fixtures/ && git clean -fd fixtures/`.
