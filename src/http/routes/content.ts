import { Router } from 'express'
import { join } from 'node:path'
import { z } from 'zod'
import { atomicWriteFile } from '../../lib/fsx.js'
import { serializeThreads } from '../../schemas/parse.js'
import { mergeMonsters, searchByName } from '../../srd/index.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

export function contentRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.get('/api/status', h(async (req, res) => {
    const c = await ctx.getCampaign()
    res.json({
      campaign: c.meta.name,
      ai: { ...ctx.claudeStatus, model: ctx.claude.model },
      problems: c.problems.length,
    })
  }))

  r.get('/api/campaign', h(async (req, res) => {
    const c = await ctx.getCampaign()
    res.json({ meta: c.meta, partyState: c.partyState })
  }))

  r.get('/api/problems', h(async (req, res) => {
    res.json({ problems: (await ctx.getCampaign()).problems })
  }))

  r.get('/api/adventures', h(async (req, res) => {
    const c = await ctx.getCampaign()
    res.json({ adventures: c.adventures.map(({ slug, title, scenes }) => ({ slug, title, scenes })) })
  }))

  r.get('/api/adventures/:slug', h(async (req, res) => {
    const adv = (await ctx.getCampaign()).adventures.find((a) => a.slug === req.params.slug)
    if (!adv) {
      res.status(404).json({ error: 'adventure not found' })
      return
    }
    res.json({ adventure: adv })
  }))

  r.get('/api/npcs', h(async (req, res) => {
    res.json({ npcs: (await ctx.getCampaign()).npcs })
  }))

  r.get('/api/npcs/:slug', h(async (req, res) => {
    const npc = (await ctx.getCampaign()).npcs.find((n) => n.slug === req.params.slug)
    if (!npc) {
      res.status(404).json({ error: 'npc not found' })
      return
    }
    res.json({ npc })
  }))

  r.get('/api/locations', h(async (req, res) => {
    res.json({ locations: (await ctx.getCampaign()).locations })
  }))

  r.get('/api/locations/:slug', h(async (req, res) => {
    const loc = (await ctx.getCampaign()).locations.find((l) => l.slug === req.params.slug)
    if (!loc) {
      res.status(404).json({ error: 'location not found' })
      return
    }
    res.json({ location: loc })
  }))

  r.get('/api/threads', h(async (req, res) => {
    res.json({ threads: (await ctx.getCampaign()).threads })
  }))

  r.patch('/api/threads', h(async (req, res) => {
    const { index, done } = z.object({ index: z.number().int().min(0), done: z.boolean() }).parse(req.body)
    const c = await ctx.getCampaign()
    if (index >= c.threads.length) {
      res.status(404).json({ error: 'thread not found' })
      return
    }
    const threads = c.threads.map((t, i) => (i === index ? { ...t, done } : t))
    await atomicWriteFile(join(ctx.dir, 'threads.md'), serializeThreads(threads))
    ctx.invalidate()
    res.json({ threads })
  }))

  r.get('/api/rules/monsters', h(async (req, res) => {
    const c = await ctx.getCampaign()
    const all = mergeMonsters(ctx.srd.monsters, c.homebrew)
    res.json({ monsters: searchByName(all, String(req.query.q ?? '')) })
  }))

  r.get('/api/rules/spells', h(async (req, res) => {
    res.json({ spells: searchByName(ctx.srd.spells, String(req.query.q ?? '')) })
  }))

  r.get('/api/rules/conditions', h(async (req, res) => {
    const q = String(req.query.q ?? '')
    res.json({ conditions: q ? searchByName(ctx.srd.conditions, q) : ctx.srd.conditions })
  }))

  return r
}
