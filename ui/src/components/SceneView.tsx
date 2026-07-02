import { marked } from 'marked'
import type { Adventure } from '../types'
import { sceneSection } from '../lib/scenes'

export function SceneView(props: {
  adventure: Adventure
  sceneId: string
  combatActive: boolean
  onStartCombat: (encounterSlug: string) => void
}) {
  const md = sceneSection(props.adventure.outline, props.sceneId)
  const encounters = props.adventure.encounters.filter((e) => e.scene === props.sceneId)
  return (
    <div>
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">
        adventures / {props.adventure.slug} / outline.md
      </p>
      <div className="scene-md" dangerouslySetInnerHTML={{ __html: marked.parse(md) as string }} />
      {encounters.map((e) => (
        <div key={e.slug} className="mt-4 flex max-w-[65ch] items-center justify-between rounded border border-zinc-700 bg-zinc-900 p-3">
          <div>
            <p className="font-semibold">⚔ {e.name}</p>
            <p className="text-xs text-zinc-400">
              {e.monsters.map((m) => `${m.count} × ${m.ref}`).join(', ')}
              {e.notes ? ` — ${e.notes}` : ''}
            </p>
          </div>
          <button
            className="rounded bg-amber-500 px-3 py-1.5 font-semibold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            disabled={props.combatActive}
            onClick={() => props.onStartCombat(e.slug)}
          >
            {props.combatActive ? 'In combat' : 'Start combat'}
          </button>
        </div>
      ))}
    </div>
  )
}
