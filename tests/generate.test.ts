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
