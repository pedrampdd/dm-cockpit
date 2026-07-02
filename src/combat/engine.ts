import { slugify } from '../lib/fsx.js'
import type { Combatant, CombatState } from '../schemas/state.js'

export type NewCombatant = Omit<Combatant, 'id'>

function assignId(existing: Combatant[], name: string): string {
  const base = slugify(name) || 'combatant'
  let id = base
  for (let n = 2; existing.some((c) => c.id === id); n++) id = `${base}-${n}`
  return id
}

export function createCombat(encounterName: string, entrants: NewCombatant[]): CombatState {
  const combatants: Combatant[] = []
  for (const e of [...entrants].sort((a, b) => b.initiative - a.initiative)) {
    combatants.push({ ...e, id: assignId(combatants, e.name) })
  }
  return { encounterName, round: 1, turnIndex: 0, combatants }
}

function mapCombatant(s: CombatState, id: string, fn: (c: Combatant) => Combatant): CombatState {
  return { ...s, combatants: s.combatants.map((c) => (c.id === id ? fn(c) : c)) }
}

export const withDamage = (s: CombatState, id: string, n: number): CombatState =>
  mapCombatant(s, id, (c) => ({ ...c, hp: Math.max(0, c.hp - n) }))

export const withHeal = (s: CombatState, id: string, n: number): CombatState =>
  mapCombatant(s, id, (c) => ({ ...c, hp: Math.min(c.maxHp, c.hp + n) }))

export const withCondition = (s: CombatState, id: string, cond: string): CombatState =>
  mapCombatant(s, id, (c) => (c.conditions.includes(cond) ? c : { ...c, conditions: [...c.conditions, cond] }))

export const withoutCondition = (s: CombatState, id: string, cond: string): CombatState =>
  mapCombatant(s, id, (c) => ({ ...c, conditions: c.conditions.filter((x) => x !== cond) }))

function reindex(s: CombatState, combatants: Combatant[], activeId: string | undefined): CombatState {
  const idx = combatants.findIndex((c) => c.id === activeId)
  return { ...s, combatants, turnIndex: idx >= 0 ? idx : 0 }
}

export function withInitiative(s: CombatState, id: string, value: number): CombatState {
  const activeId = s.combatants[s.turnIndex]?.id
  const combatants = s.combatants
    .map((c) => (c.id === id ? { ...c, initiative: value } : c))
    .sort((a, b) => b.initiative - a.initiative)
  return reindex(s, combatants, activeId)
}

export function nextTurn(s: CombatState): CombatState {
  if (s.combatants.length === 0) return s
  let { round, turnIndex } = s
  for (let i = 0; i < s.combatants.length; i++) {
    turnIndex += 1
    if (turnIndex >= s.combatants.length) {
      turnIndex = 0
      round += 1
    }
    if (s.combatants[turnIndex].hp > 0) break
  }
  return { ...s, round, turnIndex }
}

export function addCombatant(s: CombatState, e: NewCombatant): CombatState {
  const activeId = s.combatants[s.turnIndex]?.id
  const combatants = [...s.combatants, { ...e, id: assignId(s.combatants, e.name) }]
    .sort((a, b) => b.initiative - a.initiative)
  return reindex(s, combatants, activeId)
}

export function removeCombatant(s: CombatState, id: string): CombatState {
  const activeId = s.combatants[s.turnIndex]?.id
  return reindex(s, s.combatants.filter((c) => c.id !== id), activeId)
}

export function summarize(s: CombatState): string {
  const down = s.combatants.filter((c) => c.hp <= 0).map((c) => c.name)
  const standing = s.combatants.filter((c) => c.hp > 0).map((c) => `${c.name} ${c.hp}/${c.maxHp}`)
  return `Combat ended (${s.encounterName}, round ${s.round}). ` +
    `Down: ${down.join(', ') || 'none'}. Standing: ${standing.join(', ') || 'none'}.`
}
