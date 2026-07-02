import type { Monster, Named } from '../types'

const mod = (v: number) => {
  const m = Math.floor((v - 10) / 2)
  return `${v} (${m >= 0 ? '+' : ''}${m})`
}

function Block({ title, items }: { title?: string; items: Named[] }) {
  if (items.length === 0) return null
  return (
    <>
      {title && <p className="mt-2 text-[11px] font-semibold uppercase tracking-wider text-amber-400">{title}</p>}
      {items.map((a) => (
        <p key={a.name} className="mt-1 text-zinc-300">
          <span className="font-semibold italic">{a.name}.</span> {a.desc}
        </p>
      ))}
    </>
  )
}

export function StatBlock({ monster: m }: { monster: Monster }) {
  const line = (label: string, v?: string) => (v ? <p><span className="font-semibold">{label}</span> {v}</p> : null)
  return (
    <div className="max-w-[52ch] rounded border border-amber-900/60 bg-[#1d1a14] p-4 text-[13px] leading-snug">
      <h3 className="font-serif text-lg font-semibold text-amber-400">{m.name}</h3>
      <p className="mb-2 text-xs italic text-zinc-400">
        {m.size} {m.type}{m.alignment ? `, ${m.alignment}` : ''} · CR {m.cr}
      </p>
      <p>
        <span className="font-semibold">AC</span> {m.ac}{m.acNote ? ` (${m.acNote})` : ''} ·{' '}
        <span className="font-semibold">HP</span> {m.hp}{m.hitDice ? ` (${m.hitDice})` : ''} ·{' '}
        <span className="font-semibold">Speed</span> {m.speed}
      </p>
      <div className="my-2 grid grid-cols-6 gap-1 text-center font-mono text-xs">
        {(['str', 'dex', 'con', 'int', 'wis', 'cha'] as const).map((k) => (
          <div key={k}>
            <p className="text-[10px] uppercase text-amber-400">{k}</p>
            <p>{mod(m.abilities[k])}</p>
          </div>
        ))}
      </div>
      {line('Saves', m.saves)}
      {line('Skills', m.skills)}
      {line('Vulnerable', m.vulnerabilities)}
      {line('Resistant', m.resistances)}
      {line('Immune', m.immunities)}
      {line('Condition immune', m.conditionImmunities)}
      {line('Senses', m.senses)}
      {line('Languages', m.languages)}
      <Block items={m.traits} />
      <Block title="Actions" items={m.actions} />
      <Block title="Reactions" items={m.reactions} />
      <Block title="Legendary actions" items={m.legendaryActions} />
    </div>
  )
}
