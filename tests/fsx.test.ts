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
