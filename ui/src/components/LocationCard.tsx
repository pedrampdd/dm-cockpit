import { marked } from 'marked'
import type { Location } from '../types'

export function LocationCard({ location }: { location: Location }) {
  return (
    <div className="max-w-[65ch] rounded border border-zinc-800 bg-zinc-900 p-4">
      <p className="mb-1 text-[11px] uppercase tracking-wider text-zinc-500">locations / {location.slug}.md</p>
      <h2 className="font-serif text-xl font-semibold">{location.name}</h2>
      {location.region && <p className="mb-3 text-xs text-zinc-400">{location.region}</p>}
      <div className="scene-md" dangerouslySetInnerHTML={{ __html: marked.parse(location.body) as string }} />
    </div>
  )
}
