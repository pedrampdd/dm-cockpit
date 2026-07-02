import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { readTextIfExists } from '../lib/fsx.js'

const pad = (n: number) => String(n).padStart(2, '0')

function dateStamp(now: Date): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function sessionFilePath(dir: string, now: Date = new Date()): string {
  return join(dir, 'sessions', `${dateStamp(now)}.md`)
}

export async function startSession(dir: string, now: Date = new Date()): Promise<{ file: string; created: boolean }> {
  const file = sessionFilePath(dir, now)
  if ((await readTextIfExists(file)) !== null) return { file, created: false }
  await mkdir(join(dir, 'sessions'), { recursive: true })
  await appendFile(file, `# Session — ${dateStamp(now)}\n\n`, 'utf8')
  await appendLog(dir, 'Session started', now)
  return { file, created: true }
}

export async function appendLog(dir: string, text: string, now: Date = new Date()): Promise<void> {
  await mkdir(join(dir, 'sessions'), { recursive: true })
  await appendFile(sessionFilePath(dir, now), `- ${pad(now.getHours())}:${pad(now.getMinutes())} ${text}\n`, 'utf8')
}

export async function readToday(dir: string, now: Date = new Date()): Promise<string> {
  return (await readTextIfExists(sessionFilePath(dir, now))) ?? ''
}

export async function readLogTail(dir: string, n = 15, now: Date = new Date()): Promise<string[]> {
  return (await readToday(dir, now)).split('\n').filter((l) => l.startsWith('- ')).slice(-n)
}

export async function appendRecap(dir: string, recap: string, now: Date = new Date()): Promise<void> {
  await appendFile(sessionFilePath(dir, now), `\n## Recap\n\n${recap}\n`, 'utf8')
}
