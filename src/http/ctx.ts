import { EventEmitter } from 'node:events'
import { loadCampaign, type Campaign } from '../campaign/loader.js'
import type { ClaudeConfig } from '../ai/claude.js'
import type { Srd } from '../srd/index.js'

export interface AppCtx {
  dir: string
  srd: Srd
  claude: ClaudeConfig
  claudeStatus: { ok: boolean; version: string | null }
  bus: EventEmitter
  getCampaign(): Promise<Campaign>
  invalidate(): void
}

export function createCtx(opts: {
  dir: string
  srd: Srd
  claude: ClaudeConfig
  claudeStatus: { ok: boolean; version: string | null }
}): AppCtx {
  let cache: Promise<Campaign> | null = null
  return {
    ...opts,
    bus: new EventEmitter(),
    getCampaign() {
      cache ??= loadCampaign(opts.dir)
      return cache
    },
    invalidate() {
      cache = null
    },
  }
}
