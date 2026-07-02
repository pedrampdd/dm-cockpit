import { useCallback, useEffect, useState } from 'react'
import { api } from './api'
import type { AdventureSummary, CampaignInfo, CombatState, Status } from './types'
import { TopBar } from './components/TopBar'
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

  const refresh = useCallback(async () => {
    const [s, c, a, cb] = await Promise.all([api.status(), api.campaign(), api.adventures(), api.combat()])
    setStatus(s)
    setCampaign(c)
    setAdventures(a.adventures)
    setCombat(cb.combat)
  }, [])

  useEffect(() => {
    refresh().catch(console.error)
  }, [refresh])
  useSse(() => {
    refresh().catch(console.error)
  })

  return (
    <div className="flex h-full flex-col bg-zinc-950 text-zinc-200 text-sm">
      <TopBar status={status} />
      <div className="flex min-h-0 flex-1">
        <nav className="w-60 shrink-0 border-r border-zinc-800 bg-zinc-900/60 overflow-y-auto">
          {/* Task 15: <Navigator …/> */}
        </nav>
        <main className="min-w-0 flex-1 overflow-y-auto p-6">
          {/* Task 15/16: <Stage …/> */}
          {campaign && <p className="text-zinc-500">Pick something in the navigator.</p>}
        </main>
        <aside className="w-80 shrink-0 border-l border-zinc-800 bg-zinc-900/60 overflow-y-auto p-3 flex flex-col gap-3">
          {/* Task 17: <Toolbelt …/> */}
        </aside>
      </div>
    </div>
  )
}
