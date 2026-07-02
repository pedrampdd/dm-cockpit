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
