# DM Cockpit — Design Spec

**Date:** 2026-07-02
**Status:** Approved pending user review
**Repo:** `~/dm-cockpit`

## 1. Overview

A personal D&D 5e dungeon-master assistant for running one-shots and campaigns. The DM runs in-person games with a laptop behind the DM screen; this app is the private cockpit on that laptop.

Two cooperating surfaces over one shared data directory:

1. **The app** — a local web app (TypeScript/Node server + React UI on `127.0.0.1`) used *during play*: session view of prepped content, combat tracker, SRD rules lookup, AI improv buttons, session log.
2. **Claude Code + the `dm-prep` skill** — used *between sessions* for heavy authoring: building one-shots, ingesting purchased module PDFs (e.g. Curse of Strahd), creating NPCs/encounters, session briefings. It writes files directly into the campaign directory; the app hot-reloads.

AI generation uses the DM's existing Claude subscription via **headless Claude Code** (`claude -p --output-format json`) spawned as a subprocess. No Anthropic API key, no separate billing.

### Goals (v1)

- Run a full in-person 5e session from the cockpit with no mid-session file editing.
- Combat tracker that survives an app/laptop crash mid-fight.
- Context-aware AI improv (NPC, encounter, loot, names, ruling, freeform) in seconds, with nothing generated ever evaporating — improv output is persisted into campaign data.
- Module ingestion: drop an owned module PDF into `sources/`, ask Claude Code to ingest a chapter, get runnable prep in the app's native format.
- End-of-session AI recap + thread updates.

### Non-goals (v1)

- No authoring/editing UI in the app (files + prep skill are the authoring interface).
- No player-facing view, no maps/VTT features, no audio/soundboard.
- No remote access or auth (localhost only), no multi-user.
- One campaign per running server instance (switch = restart with a different `--campaign`).
- No support for systems other than D&D 5e.

### Success criteria

- A real one-shot is run at the table using only the cockpit.
- Improv NPC generation returns in roughly 15 seconds or less.
- Kill the server mid-combat, relaunch: the fight resumes exactly where it was.
- An ingested module chapter produces an outline, encounters, NPCs, and stat blocks that render and run without manual fixes.

## 2. Architecture

```
┌────────────────────────────┐        ┌──────────────────────────┐
│ dm-cockpit app             │        │ Claude Code (terminal)   │
│  Node/Express server       │        │  + dm-prep skill         │
│  React UI (127.0.0.1)      │        │  (between sessions)      │
│                            │        │                          │
│  reads: all campaign files │        │  reads: everything incl. │
│  writes: state/*.json,     │        │         sources/ PDFs    │
│          sessions/*.md     │        │  writes: content files   │
│          (appends), npcs/  │        │  (never state/)          │
│          (improv saves)    │        │                          │
└──────────┬─────────────────┘        └────────────┬─────────────┘
           │ watches (chokidar) + SSE reload        │
           ▼                                        ▼
        ┌──────────────────────────────────────────────┐
        │ campaign directory (own git repo)            │
        └──────────────────────────────────────────────┘

  AI improv path: UI button → server → spawn `claude -p` (headless,
  JSON out, no tool use) → validate with zod → show in UI + persist
```

**Writer rules (what keeps two writers sane):**

- The **app** owns `state/` (JSON) and appends to `sessions/*.md`; it also saves AI-improvised content (e.g. new NPC files marked `improvised: true`).
- **Claude Code (prep skill)** owns content files (markdown/YAML); it never touches `state/`.
- No file is written by both concurrently in normal operation; the app tolerates external edits to any content file via watch-and-reload.

## 3. Campaign data layout

The campaign directory is separate from the app repo, human-readable, and its own git repo.

```
my-campaign/
├─ campaign.yaml          # campaign metadata + party roster
├─ sources/               # owned module PDFs (input for ingestion; app ignores)
├─ adventures/
│  └─ <adventure-slug>/
│     ├─ outline.md       # scenes/chapters, read-aloud text, DM notes
│     └─ encounters.yaml  # the adventure's encounters
├─ npcs/<slug>.md         # frontmatter + freeform body
├─ locations/<slug>.md    # frontmatter + freeform body
├─ monsters/<slug>.yaml   # homebrew/non-SRD stat blocks (SRD-compatible shape)
├─ threads.md             # unresolved hooks: markdown checkbox list
├─ sessions/<YYYY-MM-DD>.md  # per-session log + recap
└─ state/
   ├─ party.json          # current HP, conditions, notable inventory
   └─ combat.json         # active encounter state (absent when no combat)
```

### File formats

**`campaign.yaml`**

```yaml
name: Curse of Strahd
system: dnd5e
party:
  - player: Sara
    character: Thorin
    class: Fighter
    level: 3
    ac: 18
    maxHp: 28
    passivePerception: 12
```

**NPC (`npcs/<slug>.md`)** — frontmatter: `name` (required), `role`, `location` (location slug), `status` (`alive|dead|missing|unknown`, default `alive`), `statblock` (SRD or homebrew monster slug, for when they fight), `improvised` (bool, default false), `tags` (list; convention `thread:<slug>` links to threads). Body: freeform markdown (voice, wants, secrets).

**Location (`locations/<slug>.md`)** — frontmatter: `name` (required), `region`, `tags`. Body freeform.

**`encounters.yaml`**

```yaml
encounters:
  - slug: warehouse-ambush
    name: Warehouse Ambush
    scene: chapter-1        # optional anchor into outline.md headings
    monsters:
      - ref: bandit         # SRD slug or monsters/<slug>
        count: 4
      - ref: bandit-captain
        count: 1
    notes: "Bandits use crates as cover; captain flees at half HP"
```

**Homebrew monster (`monsters/<slug>.yaml`)** — same field shape as the bundled SRD monster JSON (name, size, type, alignment, ac, hp + hit dice, speeds, ability scores, saves/skills, resistances/immunities, senses, languages, CR, traits/actions/reactions/legendary actions as `{name, desc}` lists). One schema everywhere means the stat-block renderer and combat tracker don't care where a monster came from.

**`threads.md`** — `- [ ] description #tag` checkbox list; app renders it, end-of-session recap proposes check-offs/additions.

**Session log (`sessions/<date>.md`)** — created by "Start session"; the app appends timestamped one-line events, both automatic (scene opened, combat started/ended with outcome, improv content saved) and DM-entered quick notes; "End session" appends an AI-written recap section. The log doubles as the AI's live context during play (see §4).

**`state/party.json`** — current HP/conditions/inventory notes per character, keyed by character name.
**`state/combat.json`** — encounter ref, round number, ordered combatants `{id, name, side, initiative, maxHp, hp, ac, conditions[], monsterRef?}`, active turn index. Deleted (after summary is logged) when combat ends.

### 5e rules content

The app bundles the **SRD 5.1 dataset as JSON** (monsters, spells, conditions) — searchable offline. `monsters/` layers homebrew on top; slugs in `monsters/` shadow SRD slugs on collision. Non-SRD monsters from owned modules are extracted by the prep skill into `monsters/` for personal use; nothing is redistributed.

### Validation

All file schemas are defined as **zod schemas in one module** — the same schemas back the server's parsers, the `dm-cockpit validate` CLI command, and the JSON-response validation for AI calls. `validate` prints per-file errors and exits non-zero on any failure.

## 4. Server & API

Single process: `dm-cockpit --campaign <dir> [--port 7777] [--ai-model <model>]`. Binds `127.0.0.1` only; serves the built React app and a JSON API. Malformed content files produce per-file warnings (surfaced in the UI); they never crash the server. All `state/` writes are atomic (write temp file, rename).

**Content (read):**
- `GET /api/campaign` — campaign metadata + party roster + current party state
- `GET /api/adventures` / `GET /api/adventures/:slug` — outline (parsed markdown, scene headings) + encounters
- `GET /api/npcs[/:slug]`, `GET /api/locations[/:slug]`, `GET /api/threads`
- `GET /api/rules/monsters?q=`, `GET /api/rules/spells?q=`, `GET /api/rules/conditions[?q=]` — merged SRD + homebrew search
- `GET /api/problems` — current file parse/validation warnings

**Combat (write):**
- `POST /api/combat/start` — from an encounter slug (monsters instantiated with rolled or static initiative; party seeded from roster, DM enters player initiative) or an ad-hoc monster list (improv encounters)
- `PATCH /api/combat` — apply damage/heal, add/remove condition, set initiative, advance turn/round, add/remove combatant
- `POST /api/combat/end` — appends a one-paragraph summary to the session log, deletes `combat.json`
- Every mutation persists `combat.json` before responding.

**Session:**
- `POST /api/session/start` — creates today's log file (idempotent)
- `POST /api/session/log` — append a one-line note
- `POST /api/session/end` — AI recap: proposed recap text + thread updates returned to the UI, DM confirms, then written to the session file and `threads.md`

**AI:**
- `POST /api/ai/generate` — `{type: "npc"|"encounter"|"loot"|"names"|"ruling"|"improv", hint, context}`; returns typed JSON. For `npc`/`encounter`, a follow-up `POST /api/ai/save` persists to `npcs/` / the current adventure's `encounters.yaml`.

**Live reload:** chokidar watches the campaign dir; `GET /api/events` (SSE) pushes `changed` events; the UI refetches what's open.

### Headless Claude integration

- Spawn `claude -p --output-format json` with a task-specific prompt template + a compact auto-assembled context block: party summary (roster + current HP/conditions), open scene, NPCs present in the open location, open threads, **the tail of today's session log (last ~15 entries)**, and the DM's hint text. The session log is the AI's live memory of the night: the app auto-logs scene opens, combat start/end + outcome, and improv saves, and the DM adds one-line quick-log notes for story beats the app can't observe ("party sided with the smugglers"). The quick-log input is focusable from anywhere via keyboard shortcut to keep that habit frictionless.
- Prompt demands **only JSON matching the zod schema** for the request type; response is parsed and validated; one automatic retry on invalid output; then a visible error with a "regenerate" button.
- Tool use is disabled for these calls (pure text generation); timeout ~60s.
- Model is configurable (`--ai-model`). The end-of-session recap is the largest in-app call (input: one session log); anything bigger — one-shot building, module ingestion — belongs to interactive Claude Code via the prep skill, so in-app calls stay fast.
- If `claude` is missing or logged out: a clear banner with the fix; all non-AI features keep working.
- Generation result types: `npc` → NPC frontmatter+body; `encounter` → `encounters.yaml` entry (plus homebrew monster YAML if it invents one); `loot` → item list with rarity/attunement notes; `names` → list of names fitting a culture/context hint; `ruling` → short ruling + relevant SRD rule reference; `improv` → freeform markdown. Saves are logged to the session journal.

## 5. UI

Dark-theme three-panel cockpit, laptop-sized:

- **Left — Navigator:** current adventure's scene tree; tabs for NPCs, locations, threads, party. Click → opens on stage.
- **Center — Stage:** the active thing. Scene view distinguishes read-aloud text from DM notes. NPC/location/monster cards. **Combat mode** takes the stage: initiative list with HP bars, AC, conditions; click a combatant → full stat block; damage/heal/condition in ≤2 clicks; turn/round advance; "end combat" writes the log summary.
- **Right — Toolbelt (always visible):** AI improv buttons (NPC / Encounter / Loot / Names / Ruling / freeform Help) with a pre-filled "where are we" context field; quick-log input; dice roller (standard dice + modifier, roll log); SRD rules search.

**Session flow:** Start session → run scenes from navigator → combat on stage as needed → improv from toolbelt → End session → review AI recap + thread updates → confirm → written to files.

A slim top bar shows campaign name, session state, file-problem indicator (click → problem list), and AI status.

## 6. The `dm-prep` skill

Lives in the app repo (`skill/dm-prep/`), installed by copying/rsyncing into `~/.claude/skills/dm-prep/`. Contents:

- **Format reference** — every schema above, with examples, so generated files always validate.
- **Writer rules** — never write `state/`; never edit another file's improv saves without being asked; keep slugs kebab-case and unique.
- **Jobs (prompt playbooks):**
  - *Ingest module chapter:* read the named chapter from `sources/<module>.pdf` (page-ranged reads), distill into `adventures/<module>/<chapter>/outline.md`, `encounters.yaml`, `npcs/`, `monsters/` (non-SRD stat blocks from the owned copy), and merge hooks into `threads.md`. Respect DM overrides ("my party already killed the coachman").
  - *Build one-shot:* from a premise + party info in `campaign.yaml`, produce a complete runnable adventure (3–5 scenes, balanced encounters, NPCs, loot).
  - *Create/revise content:* NPCs, encounters (CR-balanced to the party), locations.
  - *Session briefing:* read recent `sessions/` + `threads.md`, summarize where things stand and what to prep.
  - *Post-session cleanup:* polish improvised NPCs, reconcile threads.
- **Self-validation:** after writing, run `dm-cockpit validate` and fix any reported errors before finishing.

## 7. Tech stack

- TypeScript, Node ≥20, single repo `~/dm-cockpit`
- Server: Express; UI: React + Vite + Tailwind
- zod (all schemas), chokidar (watch), SSE (reload), gray-matter/yaml (parsing)
- Vitest for tests
- SRD 5.1 JSON dataset bundled under `data/srd/`

## 8. Testing

- **Unit (Vitest):** file parsing + zod schemas (good/bad fixtures); combat state machine (initiative ordering, damage/conditions, turn advance, persistence round-trip: serialize → reload → identical); AI response parsing/validation.
- **AI boundary:** a fake `claude` executable on `PATH` in tests returns canned JSON — deterministic and free; includes malformed-output cases to exercise the retry path.
- **Fixture campaign** (`fixtures/test-campaign/`): small party + tiny dungeon; drives tests and doubles as the dev sandbox/demo.
- **Manual E2E:** run the app on the fixture campaign and click through the session flow. No browser-automation suite in v1.

## 9. Risks & mitigations

- **Claude Code CLI behavior changes (flags, output format):** the spawn happens in one adapter module with a version check at startup; tests run against the fake binary, so breakage is contained and visible.
- **Subscription rate limits at the table:** improv calls are small and infrequent; if a call is rejected, the error banner says so — the game continues without AI.
- **Module PDFs vary wildly in layout:** ingestion is interactive Claude Code (not a batch pipeline), so the DM steers and corrects during ingestion; `validate` catches format drift.
- **Two writers, one directory:** covered by the writer rules + watch-and-reload + atomic state writes.

## 10. Future (explicitly deferred)

In-app authoring/editing UI; player-facing screen; maps; audio; multi-campaign dashboard; browser-automation E2E; packaging (single binary / desktop wrapper).
