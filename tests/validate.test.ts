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
