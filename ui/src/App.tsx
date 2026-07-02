import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import type { Adventure, AdventureSummary, CampaignInfo, CombatState, Location, Npc, Status, Thread } from './types'
import { TopBar } from './components/TopBar'
import { Navigator } from './components/Navigator'
import { Stage } from './components/Stage'
import { Toolbelt } from './components/Toolbelt'
import { useSse } from './useSse'

export type Tab = 'scenes' | 'npcs' | 'locations' | 'threads' | 'party'
export type OpenRef =
  | { kind: 'scene'; adventure: string; scene: string }
  | { kind: 'npc'; slug: string }
  | { kind: 'location'; slug: string }
  | null

export default function App() {
  const [status, setStatus] = useState<Status | null>(null)
  const [campaign, setCampaign] = useState<CampaignInfo | null>(null)
  const [adventures, setAdventures] = useState<AdventureSummary[]>([])
  const [combat, setCombat] = useState<CombatState | null>(null)
  const [tab, setTab] = useState<Tab>('scenes')
  const [open, setOpen] = useState<OpenRef>(null)
  const [npcs, setNpcs] = useState<Npc[]>([])
  const [locations, setLocations] = useState<Location[]>([])
  const [threads, setThreads] = useState<Thread[]>([])
  const [adventureDetail, setAdventureDetail] = useState<Adventure | null>(null)

  const refresh = useCallback(async () => {
    const [s, c, a, cb, n, l, t] = await Promise.all([
      api.status(), api.campaign(), api.adventures(), api.combat(),
      api.npcs(), api.locations(), api.threads(),
    ])
    setStatus(s); setCampaign(c); setAdventures(a.adventures); setCombat(cb.combat)
    setNpcs(n.npcs); setLocations(l.locations); setThreads(t.threads)
  }, [])

  useEffect(() => {
    refresh().catch(console.error)
  }, [refresh])
  useSse(() => {
    refresh().catch(console.error)
  })

  // fetch the full adventure whenever a scene is opened:
  useEffect(() => {
    if (open?.kind === 'scene') {
      api.adventure(open.adventure).then((r) => setAdventureDetail(r.adventure)).catch(console.error)
    }
  }, [open, adventures])

  const handleToggleThread = (index: number, done: boolean) =>
    api.toggleThread(index, done).then((r) => setThreads(r.threads)).catch(console.error)
  const handleStartCombat = (encounterSlug: string) => {
    if (open?.kind !== 'scene') return
    api.startCombat({ encounter: { adventure: open.adventure, slug: encounterSlug } })
      .then((r) => setCombat(r.combat))
      .catch((e) => alert((e as Error).message))
  }

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-200 text-sm">
      <TopBar status={status} />
      <div className="flex min-h-0 flex-1">
        <nav className="w-60 shrink-0 border-r border-zinc-800 bg-zinc-900/60 overflow-y-auto">
          <Navigator
            tab={tab} onTab={setTab}
            adventures={adventures} npcs={npcs} locations={locations} threads={threads}
            campaign={campaign} open={open} onOpen={setOpen}
            onToggleThread={handleToggleThread}
          />
        </nav>
        <main className="min-w-0 flex-1 overflow-y-auto p-6">
          <Stage
            open={open} adventureDetail={adventureDetail} npcs={npcs} locations={locations}
            combat={combat} onStartCombat={handleStartCombat} onCombatChanged={setCombat}
          />
        </main>
        <aside className="w-80 shrink-0 border-l border-zinc-800 bg-zinc-900/60 overflow-y-auto p-3 flex flex-col gap-3">
          <Toolbelt
            sceneContext={
              open?.kind === 'scene' && adventureDetail
                ? `${adventureDetail.title} — ${adventureDetail.scenes.find((s) => s.id === open.scene)?.title ?? ''}`
                : ''
            }
            adventureSlug={open?.kind === 'scene' ? open.adventure : null}
            onSaved={() => refresh().catch(console.error)}
          />
        </aside>
      </div>
    </div>
  )
}
