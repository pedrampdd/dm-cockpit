export interface PartyMember {
  player: string; character: string; class: string; level: number
  ac: number; maxHp: number; passivePerception: number
}
export interface CharacterState { hp: number; conditions: string[]; inventoryNotes?: string }
export interface CampaignInfo {
  meta: { name: string; system: string; party: PartyMember[] }
  partyState: Record<string, CharacterState>
}
export interface Scene { id: string; title: string }
export interface AdventureSummary { slug: string; title: string; scenes: Scene[] }
export interface Encounter {
  slug: string; name: string; scene?: string
  monsters: { ref: string; count: number }[]; notes?: string
}
export interface Adventure extends AdventureSummary { outline: string; encounters: Encounter[] }
export interface Npc {
  slug: string; name: string; role?: string; location?: string; status: string
  statblock?: string; improvised: boolean; tags: string[]; body: string
}
export interface Location { slug: string; name: string; region?: string; tags: string[]; body: string }
export interface Thread { done: boolean; text: string; tag?: string }
export interface Named { name: string; desc: string }
export interface Monster {
  slug: string; name: string; size: string; type: string; alignment?: string
  ac: number; acNote?: string; hp: number; hitDice?: string; speed: string
  abilities: { str: number; dex: number; con: number; int: number; wis: number; cha: number }
  saves?: string; skills?: string; vulnerabilities?: string; resistances?: string
  immunities?: string; conditionImmunities?: string; senses?: string; languages?: string
  cr: string; traits: Named[]; actions: Named[]; reactions: Named[]; legendaryActions: Named[]
}
export interface Spell {
  slug: string; name: string; level: number; school: string; castingTime: string
  range: string; components: string; duration: string; desc: string
}
export interface Condition { slug: string; name: string; desc: string }
export interface Combatant {
  id: string; name: string; side: 'pc' | 'foe'; initiative: number
  hp: number; maxHp: number; ac: number; conditions: string[]; monsterRef?: string
}
export interface CombatState { encounterName: string; round: number; turnIndex: number; combatants: Combatant[] }
export interface Status { campaign: string; ai: { ok: boolean; version: string | null; model: string }; problems: number }
export interface RecapProposal { recap: string; completedThreads: number[]; newThreads: string[] }
export type GenerateType = 'npc' | 'encounter' | 'loot' | 'names' | 'ruling' | 'improv'
