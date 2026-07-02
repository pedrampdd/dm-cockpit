// Downloads the 5e SRD (2014) dataset from the 5e-bits/5e-database project
// (CC-BY-4.0 / SRD 5.1) and transforms it into dm-cockpit's compact schema.
// Run: npm run srd:build   (network required; output is committed to data/srd/)
import { mkdir, writeFile } from 'node:fs/promises'

const BASE = 'https://raw.githubusercontent.com/5e-bits/5e-database/main/src/2014/en'
const CR_FRACTIONS = { 0.125: '1/8', 0.25: '1/4', 0.5: '1/2' }

async function fetchJson(name) {
  const res = await fetch(`${BASE}/${name}`)
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`)
  return res.json()
}

const named = (xs) => (xs ?? []).map((a) => ({ name: a.name, desc: a.desc ?? '' }))
const joinList = (xs) => (xs && xs.length ? xs.join(', ') : undefined)

function transformMonster(m) {
  const acEntry = Array.isArray(m.armor_class) ? m.armor_class[0] : { value: m.armor_class }
  const profs = m.proficiencies ?? []
  const saves = profs
    .filter((p) => p.proficiency.name.startsWith('Saving Throw'))
    .map((p) => `${p.proficiency.name.replace('Saving Throw: ', '')} +${p.value}`)
  const skills = profs
    .filter((p) => p.proficiency.name.startsWith('Skill'))
    .map((p) => `${p.proficiency.name.replace('Skill: ', '')} +${p.value}`)
  const senses = m.senses
    ? Object.entries(m.senses).map(([k, v]) => `${k.replace(/_/g, ' ')} ${v}`).join(', ')
    : undefined
  return {
    slug: m.index,
    name: m.name,
    size: m.size,
    type: m.type,
    alignment: m.alignment || undefined,
    ac: acEntry?.value ?? 10,
    acNote: acEntry?.type || undefined,
    hp: m.hit_points,
    hitDice: m.hit_points_roll || undefined,
    speed: Object.entries(m.speed ?? {})
      .map(([k, v]) => (k === 'walk' ? String(v) : `${k} ${v}`))
      .join(', '),
    abilities: {
      str: m.strength, dex: m.dexterity, con: m.constitution,
      int: m.intelligence, wis: m.wisdom, cha: m.charisma,
    },
    saves: joinList(saves),
    skills: joinList(skills),
    vulnerabilities: joinList(m.damage_vulnerabilities),
    resistances: joinList(m.damage_resistances),
    immunities: joinList(m.damage_immunities),
    conditionImmunities: joinList((m.condition_immunities ?? []).map((c) => c.name)),
    senses,
    languages: m.languages || undefined,
    cr: CR_FRACTIONS[m.challenge_rating] ?? String(m.challenge_rating),
    traits: named(m.special_abilities),
    actions: named(m.actions),
    reactions: named(m.reactions),
    legendaryActions: named(m.legendary_actions),
  }
}

function transformSpell(s) {
  return {
    slug: s.index, name: s.name, level: s.level, school: s.school?.name ?? '',
    castingTime: s.casting_time, range: s.range,
    components: (s.components ?? []).join(', '),
    duration: s.duration, desc: (s.desc ?? []).join('\n\n'),
  }
}

const transformCondition = (c) => ({ slug: c.index, name: c.name, desc: (c.desc ?? []).join('\n') })

const [monsters, spells, conditions] = await Promise.all([
  fetchJson('5e-SRD-Monsters.json'),
  fetchJson('5e-SRD-Spells.json'),
  fetchJson('5e-SRD-Conditions.json'),
])
await mkdir('data/srd', { recursive: true })
await writeFile('data/srd/monsters.json', JSON.stringify(monsters.map(transformMonster)))
await writeFile('data/srd/spells.json', JSON.stringify(spells.map(transformSpell)))
await writeFile('data/srd/conditions.json', JSON.stringify(conditions.map(transformCondition)))
console.log(`monsters: ${monsters.length}, spells: ${spells.length}, conditions: ${conditions.length}`)
