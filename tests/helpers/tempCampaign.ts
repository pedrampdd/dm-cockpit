import { cpSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function tempCampaign(fixture = 'fixtures/test-campaign'): string {
  const dir = mkdtempSync(join(tmpdir(), 'campaign-'))
  cpSync(fixture, dir, { recursive: true })
  return dir
}
