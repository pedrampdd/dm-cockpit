import { Router } from 'express'
import { z } from 'zod'
import { ClaudeError } from '../../ai/claude.js'
import { buildContext, generate, GenerateError, GenerateRequestSchema } from '../../ai/generate.js'
import { saveGeneratedEncounter, saveGeneratedNpc } from '../../ai/save.js'
import { EncounterGenSchema, NpcGenSchema } from '../../schemas/generated.js'
import { appendLog, readLogTail } from '../../session/log.js'
import { mergeMonsters } from '../../srd/index.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

const SaveSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('npc'), data: NpcGenSchema }),
  z.object({ type: z.literal('encounter'), adventure: z.string().min(1), data: EncounterGenSchema }),
])

export function aiRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.post('/api/ai/generate', h(async (req, res) => {
    const parsed = GenerateRequestSchema.parse(req.body)
    const c = await ctx.getCampaign()
    const context = buildContext(c, await readLogTail(ctx.dir), parsed.scene)
    const monsterSlugs = parsed.type === 'encounter'
      ? mergeMonsters(ctx.srd.monsters, c.homebrew).map((m) => m.slug)
      : undefined
    try {
      res.json({ result: await generate(parsed, context, ctx.claude, monsterSlugs) })
    } catch (e) {
      if (e instanceof ClaudeError || e instanceof GenerateError) {
        res.status(502).json({ error: e.message })
        return
      }
      throw e
    }
  }))

  r.post('/api/ai/save', h(async (req, res) => {
    const body = SaveSchema.parse(req.body)
    if (body.type === 'encounter') {
      const c = await ctx.getCampaign()
      if (!c.adventures.find((a) => a.slug === body.adventure)) {
        res.status(404).json({ error: 'adventure not found' })
        return
      }
      const known = new Set(mergeMonsters(ctx.srd.monsters, c.homebrew).map((m) => m.slug))
      for (const { ref } of body.data.monsters) {
        if (!known.has(ref)) {
          res.status(422).json({ error: `unknown monster ref: ${ref}` })
          return
        }
      }
    }
    const file = body.type === 'npc'
      ? await saveGeneratedNpc(ctx.dir, body.data)
      : await saveGeneratedEncounter(ctx.dir, body.adventure, body.data)
    await appendLog(ctx.dir, `Saved improvised ${body.type}: ${body.data.name}`)
    ctx.invalidate()
    res.json({ file })
  }))

  return r
}
