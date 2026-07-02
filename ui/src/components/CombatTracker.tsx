import { useEffect, useState } from 'react'
import { api } from '../api'
import type { CombatState, Monster } from '../types'
import { StatBlock } from './StatBlock'

export function CombatTracker({ combat, onChanged }: {
  combat: CombatState
  onChanged: (c: CombatState | null) => void
}) {
  const [selected, setSelected] = useState<string | null>(combat.combatants[0]?.id ?? null)
  const [amount, setAmount] = useState(5)
  const [condition, setCondition] = useState('')
  const [initiative, setInitiative] = useState(10)
  const [statblock, setStatblock] = useState<Monster | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const sel = combat.combatants.find((c) => c.id === selected) ?? null

  useEffect(() => {
    if (!sel?.monsterRef) {
      setStatblock(null)
      return
    }
    api.rules.monsters(sel.name.replace(/ \d+$/, '')).then((r) => {
      setStatblock(r.monsters.find((m) => m.slug === sel.monsterRef) ?? null)
    }).catch(() => setStatblock(null))
  }, [sel?.monsterRef, sel?.name])

  const act = (payload: Record<string, unknown>) => {
    setBusy(true)
    api.patchCombat(payload)
      .then((r) => onChanged(r.combat))
      .catch((e) => setError((e as Error).message))
      .finally(() => setBusy(false))
  }

  const end = () => {
    setBusy(true)
    api.endCombat()
      .then(() => onChanged(null))
      .catch((e) => setError((e as Error).message))
      .finally(() => setBusy(false))
  }

  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">
        state / combat.json — persisted on every change
      </p>
      <div className="mb-3 flex items-center gap-3">
        <h2 className="font-serif text-xl font-semibold">⚔ {combat.encounterName}</h2>
        <span className="font-mono text-amber-400">ROUND {combat.round}</span>
        <button className="rounded border border-zinc-700 px-2 py-1 hover:border-amber-500 disabled:opacity-40" disabled={busy} onClick={() => act({ action: 'next' })}>
          Next turn ⏵
        </button>
        <button className="rounded border border-red-900 px-2 py-1 text-red-300 hover:border-red-600 disabled:opacity-40" disabled={busy} onClick={end}>
          End combat
        </button>
        {error && <span className="text-xs text-red-400">{error}</span>}
      </div>
      <div className="flex items-start gap-6">
        <div className="w-96 shrink-0">
          {combat.combatants.map((c, i) => {
            const pct = Math.max(0, (c.hp / c.maxHp) * 100)
            return (
              <button
                key={c.id}
                onClick={() => setSelected(c.id)}
                className={`mb-1.5 block w-full rounded border p-2 text-left ${
                  i === combat.turnIndex ? 'border-amber-500 bg-zinc-900' : 'border-zinc-800 bg-zinc-900/50'
                } ${c.id === selected ? 'ring-1 ring-violet-500' : ''} ${c.hp <= 0 ? 'opacity-40' : ''}`}
              >
                <div className="flex items-baseline gap-2">
                  <span className="w-6 text-center font-mono text-zinc-400">{c.initiative}</span>
                  <span className="font-semibold">{c.side === 'foe' ? '☠ ' : ''}{c.name}</span>
                  {c.conditions.map((x) => (
                    <span key={x} className="text-[10px] uppercase tracking-wide text-violet-300">{x}</span>
                  ))}
                  <span className="ml-auto font-mono text-xs text-zinc-400">AC {c.ac}</span>
                </div>
                <div className="mt-1 h-1.5 overflow-hidden rounded bg-zinc-800">
                  <div className={`h-full ${pct < 35 ? 'bg-red-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                </div>
                <p className="mt-0.5 font-mono text-[11px] text-zinc-500">{c.hp <= 0 ? 'down' : `${c.hp} / ${c.maxHp}`}</p>
              </button>
            )
          })}
          {sel && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded border border-zinc-800 p-2 text-xs">
              <span className="w-full text-zinc-400">Selected: {sel.name}</span>
              <input type="number" className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 font-mono"
                value={amount} onChange={(e) => setAmount(Number(e.target.value))} aria-label="amount" />
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-red-500 disabled:opacity-40" disabled={busy}
                onClick={() => act({ action: 'damage', id: sel.id, amount })}>Damage</button>
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-emerald-500 disabled:opacity-40" disabled={busy}
                onClick={() => act({ action: 'heal', id: sel.id, amount })}>Heal</button>
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-zinc-500 disabled:opacity-40" disabled={busy}
                onClick={() => act({ action: 'remove', id: sel.id })}>Remove</button>
              <input className="w-24 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5"
                placeholder="condition" value={condition} onChange={(e) => setCondition(e.target.value)} />
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-violet-500 disabled:opacity-40" disabled={busy}
                onClick={() => condition && act({ action: 'condition-add', id: sel.id, condition })}>+ cond</button>
              <button className="rounded border border-zinc-700 px-2 py-0.5 disabled:opacity-40" disabled={busy}
                onClick={() => condition && act({ action: 'condition-remove', id: sel.id, condition })}>− cond</button>
              <input type="number" className="w-16 rounded border border-zinc-700 bg-zinc-950 px-1 py-0.5 font-mono"
                value={initiative} onChange={(e) => setInitiative(Number(e.target.value))} aria-label="initiative" />
              <button className="rounded border border-zinc-700 px-2 py-0.5 hover:border-amber-500 disabled:opacity-40" disabled={busy}
                onClick={() => act({ action: 'initiative', id: sel.id, value: initiative })}>Set init</button>
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          {statblock
            ? <StatBlock monster={statblock} />
            : <p className="text-zinc-500">{sel?.side === 'pc' ? `${sel.name} — player character` : 'Select a monster to see its stat block.'}</p>}
        </div>
      </div>
    </div>
  )
}
