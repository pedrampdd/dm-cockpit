import type { OpenRef } from '../App'
import type { Adventure, CombatState, Location, Npc } from '../types'
import { SceneView } from './SceneView'
import { NpcCard } from './NpcCard'
import { LocationCard } from './LocationCard'
import { CombatTracker } from './CombatTracker'

export function Stage(props: {
  open: OpenRef
  adventureDetail: Adventure | null
  npcs: Npc[]
  locations: Location[]
  combat: CombatState | null
  onStartCombat: (encounterSlug: string) => void
  onCombatChanged: (c: CombatState | null) => void
}) {
  if (props.combat) {
    return <CombatTracker combat={props.combat} onChanged={props.onCombatChanged} />
  }
  const { open } = props
  if (open?.kind === 'scene' && props.adventureDetail) {
    return (
      <SceneView
        adventure={props.adventureDetail}
        sceneId={open.scene}
        combatActive={false}
        onStartCombat={props.onStartCombat}
      />
    )
  }
  if (open?.kind === 'npc') {
    const npc = props.npcs.find((n) => n.slug === open.slug)
    return npc ? <NpcCard npc={npc} /> : null
  }
  if (open?.kind === 'location') {
    const loc = props.locations.find((l) => l.slug === open.slug)
    return loc ? <LocationCard location={loc} /> : null
  }
  return <p className="text-zinc-500">Pick a scene, NPC, or place from the navigator.</p>
}
