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
