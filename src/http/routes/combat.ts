import { Router } from 'express'
import { z } from 'zod'
import {
  addCombatant, createCombat, nextTurn, removeCombatant, summarize,
  withCondition, withDamage, withHeal, withInitiative, withoutCondition,
  type NewCombatant,
} from '../../combat/engine.js'
import { clearCombat, loadCombat, saveCombat, savePartyState } from '../../combat/store.js'
import { appendLog } from '../../session/log.js'
import { abilityMod, type Monster } from '../../schemas/monster.js'
import type { CombatState } from '../../schemas/state.js'
import { mergeMonsters } from '../../srd/index.js'
import type { AppCtx } from '../ctx.js'
import { h } from '../wrap.js'

const StartSchema = z.object({
  encounter: z.object({ adventure: z.string(), slug: z.string() }).optional(),
  adhoc: z.object({
    name: z.string().min(1),
    monsters: z.array(z.object({ ref: z.string(), count: z.number().int().min(1) })).min(1),
  }).optional(),
  initiative: z.record(z.string(), z.number().int()).default({}),
})

const PatchSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('damage'), id: z.string(), amount: z.number().int().positive() }),
  z.object({ action: z.literal('heal'), id: z.string(), amount: z.number().int().positive() }),
  z.object({ action: z.literal('condition-add'), id: z.string(), condition: z.string().min(1) }),
  z.object({ action: z.literal('condition-remove'), id: z.string(), condition: z.string().min(1) }),
  z.object({ action: z.literal('initiative'), id: z.string(), value: z.number().int() }),
  z.object({ action: z.literal('next') }),
  z.object({ action: z.literal('add'), ref: z.string() }),
  z.object({ action: z.literal('remove'), id: z.string() }),
])

const rollInitiative = (m: Monster) => 1 + Math.floor(Math.random() * 20) + abilityMod(m.abilities.dex)

function foeEntrant(m: Monster, name: string, initiative: number | undefined): NewCombatant {
  return {
    name, side: 'foe',
    initiative: initiative ?? rollInitiative(m),
    hp: m.hp, maxHp: m.hp, ac: m.ac, conditions: [], monsterRef: m.slug,
  }
}

export function combatRoutes(ctx: AppCtx): Router {
  const r = Router()

  r.get('/api/combat', h(async (req, res) => {
    res.json({ combat: await loadCombat(ctx.dir) })
  }))

  r.post('/api/combat/start', h(async (req, res) => {
    const body = StartSchema.parse(req.body)
    if ((await loadCombat(ctx.dir)) !== null) {
      res.status(409).json({ error: 'combat already active' })
      return
    }
    const c = await ctx.getCampaign()
    let name: string
    let refs: { ref: string; count: number }[]
    if (body.encounter) {
      const adv = c.adventures.find((a) => a.slug === body.encounter?.adventure)
      const enc = adv?.encounters.find((e) => e.slug === body.encounter?.slug)
      if (!enc) {
        res.status(404).json({ error: 'encounter not found' })
        return
      }
      name = enc.name
      refs = enc.monsters
    } else if (body.adhoc) {
      name = body.adhoc.name
      refs = body.adhoc.monsters
    } else {
      res.status(422).json({ error: 'encounter or adhoc required' })
      return
    }

    const monsters = mergeMonsters(ctx.srd.monsters, c.homebrew)
    const entrants: NewCombatant[] = c.meta.party.map((p) => ({
      name: p.character, side: 'pc' as const,
      initiative: body.initiative[p.character] ?? 0,
      hp: c.partyState[p.character]?.hp ?? p.maxHp,
      maxHp: p.maxHp, ac: p.ac, conditions: c.partyState[p.character]?.conditions ?? [],
    }))
    for (const { ref, count } of refs) {
      const m = monsters.find((x) => x.slug === ref)
      if (!m) {
        res.status(422).json({ error: `unknown monster ref: ${ref}` })
        return
      }
      for (let i = 1; i <= count; i++) {
        const instanceName = count > 1 ? `${m.name} ${i}` : m.name
        entrants.push(foeEntrant(m, instanceName, body.initiative[instanceName]))
      }
    }
    const state = createCombat(name, entrants)
    await saveCombat(ctx.dir, state)
    await appendLog(ctx.dir, `Combat started: ${name}`)
    res.json({ combat: state })
  }))

  r.patch('/api/combat', h(async (req, res) => {
    const body = PatchSchema.parse(req.body)
    const state = await loadCombat(ctx.dir)
    if (state === null) {
      res.status(404).json({ error: 'no active combat' })
      return
    }
    let next: CombatState
    switch (body.action) {
      case 'damage': next = withDamage(state, body.id, body.amount); break
      case 'heal': next = withHeal(state, body.id, body.amount); break
      case 'condition-add': next = withCondition(state, body.id, body.condition); break
      case 'condition-remove': next = withoutCondition(state, body.id, body.condition); break
      case 'initiative': next = withInitiative(state, body.id, body.value); break
      case 'next': next = nextTurn(state); break
      case 'remove': next = removeCombatant(state, body.id); break
      case 'add': {
        const c = await ctx.getCampaign()
        const m = mergeMonsters(ctx.srd.monsters, c.homebrew).find((x) => x.slug === body.ref)
        if (!m) {
          res.status(422).json({ error: `unknown monster ref: ${body.ref}` })
          return
        }
        next = addCombatant(state, foeEntrant(m, m.name, undefined))
        break
      }
    }
    await saveCombat(ctx.dir, next)
    res.json({ combat: next })
  }))

  r.post('/api/combat/end', h(async (req, res) => {
    const state = await loadCombat(ctx.dir)
    if (state === null) {
      res.status(404).json({ error: 'no active combat' })
      return
    }
    const summary = summarize(state)
    await appendLog(ctx.dir, summary)
    // sync PC hp/conditions back to state/party.json (spec §3: app owns party state)
    const c = await ctx.getCampaign()
    const partyState = { ...c.partyState }
    for (const pc of state.combatants.filter((x) => x.side === 'pc')) {
      partyState[pc.name] = { ...partyState[pc.name], hp: pc.hp, conditions: pc.conditions }
    }
    await savePartyState(ctx.dir, partyState)
    await clearCombat(ctx.dir)
    ctx.invalidate()
    res.json({ summary })
  }))

  return r
}
