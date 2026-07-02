import { useEffect, useState } from 'react'
import { api } from '../api'
import type { Condition, Spell } from '../types'

export function RulesSearch() {
  const [q, setQ] = useState('')
  const [conditions, setConditions] = useState<Condition[]>([])
  const [spells, setSpells] = useState<Spell[]>([])
  const [openSlug, setOpenSlug] = useState<string | null>(null)

  useEffect(() => {
    if (q.trim().length < 2) {
      setConditions([]); setSpells([]); return
    }
    const t = setTimeout(() => {
      Promise.all([api.rules.conditions(q), api.rules.spells(q)])
        .then(([c, s]) => { setConditions(c.conditions); setSpells(s.spells) })
        .catch(console.error)
    }, 200)
    return () => clearTimeout(t)
  }, [q])

  const hit = (slug: string, name: string, sub: string, desc: string) => (
    <div key={slug}>
      <button className="w-full rounded px-2 py-1 text-left hover:bg-zinc-800" onClick={() => setOpenSlug(openSlug === slug ? null : slug)}>
        {name} <span className="text-xs text-zinc-500">{sub}</span>
      </button>
      {openSlug === slug && <p className="whitespace-pre-wrap px-2 pb-2 text-xs text-zinc-400">{desc}</p>}
    </div>
  )

  return (
    <div className="rounded border border-zinc-800 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Rules (SRD)</p>
      <input className="w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1"
        placeholder="condition or spell… try “restr”" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mt-1">
        {conditions.map((c) => hit(c.slug, c.name, 'condition', c.desc))}
        {spells.map((s) => hit(s.slug, s.name, `spell · level ${s.level}`, `${s.castingTime} · ${s.range} · ${s.duration}\n\n${s.desc}`))}
      </div>
    </div>
  )
}
