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
