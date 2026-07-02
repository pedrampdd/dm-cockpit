import { marked } from 'marked'
import type { Npc } from '../types'

export function NpcCard({ npc }: { npc: Npc }) {
  return (
    <div className="max-w-[65ch] rounded border border-zinc-800 bg-zinc-900 p-4">
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">npcs / {npc.slug}.md</p>
      <h2 className="font-serif text-xl font-semibold">{npc.name}</h2>
      <p className="mb-3 text-xs text-zinc-400">
        {npc.role ?? 'npc'} · {npc.status}
        {npc.location && ` · ${npc.location}`}
        {npc.improvised && ' · improvised'}
      </p>
      <div className="scene-md" dangerouslySetInnerHTML={{ __html: marked.parse(npc.body) as string }} />
    </div>
  )
}
