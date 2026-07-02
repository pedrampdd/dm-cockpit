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
