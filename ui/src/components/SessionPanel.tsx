import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import type { RecapProposal } from '../types'

export function SessionPanel() {
  const [lines, setLines] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [proposal, setProposal] = useState<RecapProposal | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const reload = () => api.session.today().then((r) => setLines(r.lines)).catch(console.error)
  useEffect(() => {
    reload()
    const t = setInterval(reload, 5000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [lines])

  // "/" focuses the quick log from anywhere (except while typing elsewhere)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.key === '/' && !['INPUT', 'TEXTAREA'].includes(target.tagName)) {
        e.preventDefault()
        inputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const log = () => {
    const text = note.trim()
    if (!text) return
    setNote('')
    api.session.log(text).then(reload).catch(console.error)
  }

  const endSession = () => {
    setBusy(true); setError('')
    api.session.end().then(setProposal).catch((e) => setError((e as Error).message)).finally(() => setBusy(false))
  }

  const confirm = () => {
    if (!proposal) return
    api.session.confirm(proposal).then(() => { setProposal(null); reload() }).catch((e) => setError((e as Error).message))
  }

  return (
    <div className="rounded border border-zinc-800 p-3">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Session log</p>
        <span className="flex gap-1.5">
          <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs hover:border-amber-500"
            onClick={() => api.session.start().then(reload)}>Start</button>
          <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs hover:border-amber-500 disabled:opacity-40"
            disabled={busy} onClick={endSession}>{busy ? 'Recapping…' : 'End session'}</button>
        </span>
      </div>
      <div ref={listRef} className="max-h-40 overflow-y-auto text-xs text-zinc-400">
        {lines.map((l, i) => <p key={i}>{l.replace(/^- /, '')}</p>)}
        {lines.length === 0 && <p className="text-zinc-600">No session today — hit Start.</p>}
      </div>
      <div className="mt-2 flex gap-1.5">
        <input ref={inputRef} className="min-w-0 flex-1 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-xs"
          placeholder='quick note… (press "/" to focus)' value={note}
          onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && log()} />
        <button className="rounded border border-zinc-700 px-2 py-0.5 text-xs" onClick={log}>Log</button>
      </div>
      {error && <p className="mt-1 text-xs text-red-400">{error}</p>}
      {proposal && (
        <div className="fixed inset-0 z-10 flex items-center justify-center bg-black/70 p-6">
          <div className="max-h-full w-[42rem] overflow-y-auto rounded border border-zinc-700 bg-zinc-900 p-5">
            <h3 className="mb-2 font-serif text-lg font-semibold text-amber-300">Session recap — review before writing</h3>
            <textarea className="h-40 w-full rounded border border-zinc-700 bg-zinc-950 p-2 text-sm"
              value={proposal.recap}
              onChange={(e) => setProposal({ ...proposal, recap: e.target.value })} />
            {proposal.completedThreads.length > 0 && (
              <p className="mt-2 text-xs text-zinc-400">Marks done: thread #{proposal.completedThreads.join(', #')}</p>
            )}
            {proposal.newThreads.length > 0 && (
              <p className="mt-1 text-xs text-zinc-400">New threads: {proposal.newThreads.join(' · ')}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button className="rounded bg-amber-500 px-3 py-1 text-sm font-semibold text-zinc-950" onClick={confirm}>
                Write to campaign
              </button>
              <button className="rounded border border-zinc-700 px-3 py-1 text-sm" onClick={() => setProposal(null)}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
