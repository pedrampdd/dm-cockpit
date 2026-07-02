import { spawn } from 'node:child_process'

export interface ClaudeConfig {
  binary: string
  model: string
  timeoutMs: number
}

export class ClaudeError extends Error {
  constructor(message: string, readonly kind: 'spawn' | 'timeout' | 'exit' | 'parse') {
    super(message)
    this.name = 'ClaudeError'
  }
}

export function runClaude(prompt: string, cfg: ClaudeConfig): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(cfg.binary, ['-p', '--output-format', 'json', '--model', cfg.model], {
      stdio: ['pipe', 'pipe', 'pipe'],
    })
    let out = ''
    let err = ''
    let settled = false
    const fail = (e: ClaudeError) => {
      if (!settled) {
        settled = true
        reject(e)
      }
    }
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      fail(new ClaudeError(`claude timed out after ${cfg.timeoutMs}ms`, 'timeout'))
    }, cfg.timeoutMs)
    child.on('error', (e) => {
      clearTimeout(timer)
      fail(new ClaudeError(`failed to start ${cfg.binary}: ${e.message}`, 'spawn'))
    })
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('close', (code) => {
      clearTimeout(timer)
      if (settled) return
      if (code !== 0) return fail(new ClaudeError(`claude exited ${code}: ${err.slice(0, 300)}`, 'exit'))
      try {
        const envelope = JSON.parse(out) as { is_error?: boolean; result?: unknown }
        if (envelope.is_error) {
          return fail(new ClaudeError(`claude error: ${String(envelope.result).slice(0, 300)}`, 'exit'))
        }
        if (typeof envelope.result !== 'string') {
          return fail(new ClaudeError('claude envelope has no result string', 'parse'))
        }
        settled = true
        resolve(envelope.result)
      } catch {
        fail(new ClaudeError(`claude stdout was not JSON: ${out.slice(0, 200)}`, 'parse'))
      }
    })
    child.stdin.end(prompt)
  })
}

export function checkClaude(binary: string): Promise<{ ok: boolean; version: string | null }> {
  return new Promise((resolve) => {
    const child = spawn(binary, ['--version'], { stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    child.on('error', () => resolve({ ok: false, version: null }))
    child.stdout.on('data', (d) => (out += d))
    child.on('close', (code) => {
      resolve(code === 0 ? { ok: true, version: out.trim() } : { ok: false, version: null })
    })
  })
}
