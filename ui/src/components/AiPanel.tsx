import { useState } from 'react'
import { api } from '../api'
import type { GenerateType } from '../types'

const TYPES: { id: GenerateType; label: string }[] = [
  { id: 'npc', label: 'NPC' }, { id: 'encounter', label: 'Encounter' }, { id: 'loot', label: 'Loot' },
  { id: 'names', label: 'Names' }, { id: 'ruling', label: 'Ruling' }, { id: 'improv', label: 'Help…' },
]

type NpcResult = { name: string; role: string; voice: string; wants: string; knows?: string; secret?: string }
type EncResult = { name: string; monsters: { ref: string; count: number }[]; notes: string }

export function AiPanel({ sceneContext, adventureSlug, onSaved }: {
  sceneContext: string
  adventureSlug: string | null
  onSaved: () => void
}) {
  const [hint, setHint] = useState('')
  const [scene, setScene] = useState(sceneContext)
  const [busy, setBusy] = useState<GenerateType | null>(null)
  const [last, setLast] = useState<{ type: GenerateType; result: unknown } | null>(null)
  const [lastType, setLastType] = useState<GenerateType | null>(null) // survives errors, powers retry
  const [error, setError] = useState('')

  // keep the scene field in sync when the DM opens a different scene, unless they edited it
  const [autoScene, setAutoScene] = useState(sceneContext)
  if (sceneContext !== autoScene) {
    setAutoScene(sceneContext)
    if (scene === autoScene) setScene(sceneContext)
  }

  const run = (type: GenerateType) => {
    setBusy(type); setLastType(type); setError(''); setLast(null)
    api.aiGenerate({ type, hint: hint || undefined, scene: scene || undefined })
      .then((r) => setLast({ type, result: r.result }))
      .catch((e) => setError((e as Error).message))
      .finally(() => setBusy(null))
  }

  const save = () => {
    if (!last) return
    const payload = last.type === 'npc'
      ? { type: 'npc' as const, data: last.result }
      : last.type === 'encounter' && adventureSlug
        ? { type: 'encounter' as const, adventure: adventureSlug, data: last.result }
        : null
    if (!payload) return
    api.aiSave(payload).then(() => { setLast(null); onSaved() }).catch((e) => setError((e as Error).message))
  }

  const render = () => {
    if (!last) return null
    const r = last.result as Record<string, unknown>
    if (last.type === 'npc') {
      const n = last.result as NpcResult
      return (
        <>
          <p className="font-serif font-semibold text-amber-300">{n.name}</p>
          <p className="text-xs text-zinc-500">{n.role}</p>
          <p className="mt-1"><b>Voice:</b> {n.voice}</p>
          <p><b>Wants:</b> {n.wants}</p>
          {n.knows && <p><b>Knows:</b> {n.knows}</p>}
          {n.secret && <p><b>Secret:</b> {n.secret}</p>}
        </>
      )
    }
    if (last.type === 'encounter') {
      const e = last.result as EncResult
      return (
        <>
          <p className="font-serif font-semibold text-amber-300">{e.name}</p>
          <p className="text-xs text-zinc-400">{e.monsters.map((m) => `${m.count} × ${m.ref}`).join(', ')}</p>
          <p className="mt-1">{e.notes}</p>
        </>
      )
    }
    if (last.type === 'loot') {
      const items = r.items as { name: string; desc: string }[]
      return <>{items.map((i) => <p key={i.name}><b>{i.name}</b> — {i.desc}</p>)}</>
    }
    if (last.type === 'names') return <p>{(r.names as string[]).join(' · ')}</p>
    if (last.type === 'ruling') {
      return (
        <>
          <p>{r.ruling as string}</p>
          {typeof r.reference === 'string' && <p className="mt-1 text-xs text-zinc-500">{r.reference}</p>}
        </>
      )
    }
    return <p className="whitespace-pre-wrap">{r.answer as string}</p>
  }

  const savable = last && (last.type === 'npc' || (last.type === 'encounter' && adventureSlug))

  return (
    <div className="rounded border border-zinc-800 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">AI improv</p>
      <div className="grid grid-cols-3 gap-1.5">
        {TYPES.map((t) => (
          <button key={t.id} disabled={busy !== null}
            className="rounded border border-zinc-700 py-1.5 text-xs hover:border-amber-500 disabled:opacity-40"
            onClick={() => run(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <input className="mt-2 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
        placeholder="hint (optional): nervous fisherman, undead-themed…"
        value={hint} onChange={(e) => setHint(e.target.value)} />
      <input className="mt-1.5 w-full rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
        placeholder="where are we (auto-filled from the open scene)"
        value={scene} onChange={(e) => setScene(e.target.value)} />
      {busy && (
        <p className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
          <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-amber-400" />
          claude -p · generating {busy} with campaign context…
        </p>
      )}
      {error && (
        <p className="mt-2 text-xs text-red-400">
          {error} <button className="underline" onClick={() => lastType && run(lastType)}>retry</button>
        </p>
      )}
      {last && (
        <div className="mt-2 rounded border border-zinc-700 bg-zinc-900 p-2 text-[13px]">
          {render()}
          <div className="mt-2 flex gap-1.5">
            {savable && (
              <button className="rounded bg-amber-500 px-2 py-0.5 text-xs font-semibold text-zinc-950" onClick={save}>
                Save to campaign
              </button>
            )}
            <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs" onClick={() => run(last.type)}>Regenerate</button>
            <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs" onClick={() => setLast(null)}>Dismiss</button>
          </div>
        </div>
      )}
    </div>
  )
}
