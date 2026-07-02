#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkClaude } from './ai/claude.js'
import { watchCampaign } from './campaign/watcher.js'
import { createApp } from './http/app.js'
import { createCtx } from './http/ctx.js'
import { loadSrd } from './srd/index.js'
import { runValidate } from './validate.js'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    campaign: { type: 'string' },
    port: { type: 'string', default: '7777' },
    'ai-model': { type: 'string', default: 'sonnet' },
    'claude-bin': { type: 'string', default: 'claude' },
    'srd-dir': { type: 'string' },
  },
})

const command = positionals[0] ?? 'serve'
if (!values.campaign) {
  console.error('usage: dm-cockpit [serve|validate] --campaign <dir>')
  process.exit(2)
}
const dir = resolve(values.campaign)
const srdDir = values['srd-dir']
  ? resolve(values['srd-dir'])
  : join(dirname(fileURLToPath(import.meta.url)), '../data/srd')

if (command === 'validate') {
  process.exit(await runValidate(dir, srdDir))
} else if (command === 'serve') {
  const srd = await loadSrd(srdDir)
  const claudeStatus = await checkClaude(values['claude-bin'])
  const ctx = createCtx({
    dir,
    srd,
    claude: { binary: values['claude-bin'], model: values['ai-model'], timeoutMs: 60000 },
    claudeStatus,
  })
  watchCampaign(dir, () => {
    ctx.invalidate()
    ctx.bus.emit('changed')
  })
  const port = Number(values.port)
  createApp(ctx).listen(port, '127.0.0.1', () => {
    console.log(`dm-cockpit serving ${dir}`)
    console.log(`  http://127.0.0.1:${port}`)
    console.log(claudeStatus.ok
      ? `  AI ready (${claudeStatus.version}, model: ${values['ai-model']})`
      : '  ⚠ claude CLI not found or not logged in — AI features disabled')
  })
} else {
  console.error(`unknown command: ${command}`)
  process.exit(2)
}
