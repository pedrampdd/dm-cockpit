import { AiPanel } from './AiPanel'
import { DicePanel } from './DicePanel'
import { RulesSearch } from './RulesSearch'
import { SessionPanel } from './SessionPanel'

export function Toolbelt({ sceneContext, adventureSlug, onSaved }: {
  sceneContext: string
  adventureSlug: string | null
  onSaved: () => void
}) {
  return (
    <>
      <AiPanel sceneContext={sceneContext} adventureSlug={adventureSlug} onSaved={onSaved} />
      <DicePanel />
      <RulesSearch />
      <SessionPanel />
    </>
  )
}
