import type { Tab, OpenRef } from '../App'
import type { AdventureSummary, CampaignInfo, Location, Npc, Thread } from '../types'

const TABS: { id: Tab; label: string }[] = [
  { id: 'scenes', label: 'Scenes' },
  { id: 'npcs', label: 'NPCs' },
  { id: 'locations', label: 'Places' },
  { id: 'threads', label: 'Threads' },
  { id: 'party', label: 'Party' },
]

const itemCls = (active: boolean) =>
  `block w-full rounded px-2 py-1.5 text-left hover:bg-zinc-800 ${active ? 'bg-zinc-800 text-amber-300' : 'text-zinc-300'}`

export function Navigator(props: {
  tab: Tab
  onTab: (t: Tab) => void
  adventures: AdventureSummary[]
  npcs: Npc[]
  locations: Location[]
  threads: Thread[]
  campaign: CampaignInfo | null
  open: OpenRef
  onOpen: (o: OpenRef) => void
  onToggleThread: (index: number, done: boolean) => void
}) {
  const { tab, open } = props
  return (
    <div>
      <div className="flex border-b border-zinc-800 text-xs">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => props.onTab(t.id)}
            className={`flex-1 py-2 ${tab === t.id ? 'border-b-2 border-amber-400 text-amber-300' : 'text-zinc-500 hover:text-zinc-300'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="p-2">
        {tab === 'scenes' &&
          props.adventures.map((a) => (
            <div key={a.slug} className="mb-3">
              <p className="px-2 pb-1 text-[11px] uppercase tracking-wider text-zinc-500">{a.title}</p>
              {a.scenes.map((s) => (
                <button
                  key={s.id}
                  className={itemCls(open?.kind === 'scene' && open.scene === s.id)}
                  onClick={() => props.onOpen({ kind: 'scene', adventure: a.slug, scene: s.id })}
                >
                  {s.title}
                </button>
              ))}
            </div>
          ))}
        {tab === 'npcs' &&
          props.npcs.map((n) => (
            <button
              key={n.slug}
              className={itemCls(open?.kind === 'npc' && open.slug === n.slug)}
              onClick={() => props.onOpen({ kind: 'npc', slug: n.slug })}
            >
              {n.name}
              <span className="block text-xs text-zinc-500">
                {n.role ?? 'npc'}{n.improvised ? ' · improvised' : ''}
              </span>
            </button>
          ))}
        {tab === 'locations' &&
          props.locations.map((l) => (
            <button
              key={l.slug}
              className={itemCls(open?.kind === 'location' && open.slug === l.slug)}
              onClick={() => props.onOpen({ kind: 'location', slug: l.slug })}
            >
              {l.name}
              {l.region && <span className="block text-xs text-zinc-500">{l.region}</span>}
            </button>
          ))}
        {tab === 'threads' &&
          props.threads.map((t, i) => (
            <button key={i} className={itemCls(false)} onClick={() => props.onToggleThread(i, !t.done)}>
              <span className={t.done ? 'text-zinc-600 line-through' : ''}>
                {t.done ? '☑' : '☐'} {t.text}
              </span>
              {t.tag && <span className="block text-xs text-zinc-600">#{t.tag}</span>}
            </button>
          ))}
        {tab === 'party' &&
          props.campaign?.meta.party.map((p) => {
            const st = props.campaign?.partyState[p.character]
            return (
              <div key={p.character} className="px-2 py-1.5">
                <p>
                  {p.character} <span className="text-zinc-500">({p.player})</span>
                </p>
                <p className="text-xs text-zinc-500">
                  {p.class} {p.level} · AC {p.ac} · PP {p.passivePerception} · HP {st?.hp ?? p.maxHp}/{p.maxHp}
                  {st && st.conditions.length > 0 && ` · ${st.conditions.join(', ')}`}
                </p>
              </div>
            )
          })}
      </div>
    </div>
  )
}
