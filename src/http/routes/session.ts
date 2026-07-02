import { Router } from 'express'
import { join } from 'node:path'
import { z } from 'zod'
import { generateRecap, GenerateError } from '../../ai/generate.js'
import { ClaudeError } from '../../ai/claude.js'
import { atomicWriteFile } from '../../lib/fsx.js'
import { serializeThreads } from '../../schemas/parse.js'
import { appendLog, appendRecap, readLogTail, readToday, startSession } from '../../session/log.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

const ConfirmSchema = z.object({
  recap: z.string().min(1),
  completedThreads: z.array(z.number().int().min(0)).default([]),
  newThreads: z.array(z.string().min(1)).default([]),
})

export function sessionRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.post('/api/session/start', h(async (req, res) => {
    res.json(await startSession(ctx.dir))
  }))

  r.post('/api/session/log', h(async (req, res) => {
    const { text } = z.object({ text: z.string().min(1).max(300) }).parse(req.body)
    await appendLog(ctx.dir, text)
    res.status(204).end()
  }))

  r.get('/api/session/today', h(async (req, res) => {
    res.json({ lines: await readLogTail(ctx.dir, 1000) })
  }))

  r.post('/api/session/end', h(async (req, res) => {
    const log = await readToday(ctx.dir)
    const { threads } = await ctx.getCampaign()
    try {
      res.json(await generateRecap(log, threads, ctx.claude))
    } catch (e) {
      if (e instanceof ClaudeError || e instanceof GenerateError) {
        res.status(502).json({ error: e.message })
        return
      }
      throw e
    }
  }))

  r.post('/api/session/end/confirm', h(async (req, res) => {
    const body = ConfirmSchema.parse(req.body)
    const { threads } = await ctx.getCampaign()
    const done = new Set(body.completedThreads)
    const updated = [
      ...threads.map((t, i) => (done.has(i) ? { ...t, done: true } : t)),
      ...body.newThreads.map((text) => ({ done: false, text, tag: undefined })),
    ]
    await appendRecap(ctx.dir, body.recap)
    await appendLog(ctx.dir, 'Session ended')
    await atomicWriteFile(join(ctx.dir, 'threads.md'), serializeThreads(updated))
    ctx.invalidate()
    res.status(204).end()
  }))

  return r
}
