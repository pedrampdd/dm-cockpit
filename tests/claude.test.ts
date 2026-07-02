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
