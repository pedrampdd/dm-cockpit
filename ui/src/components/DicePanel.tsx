import { useState } from 'react'
import { roll } from '../lib/dice'

const DICE = [20, 12, 10, 8, 6, 4]

export function DicePanel() {
  const [result, setResult] = useState<{ die: number; value: number } | null>(null)
  return (
    <div className="rounded border border-zinc-800 p-3">
      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">Dice</p>
      <div className="grid grid-cols-6 gap-1.5">
        {DICE.map((d) => (
          <button key={d} className="rounded border border-zinc-700 py-1 font-mono text-xs hover:border-amber-500"
            onClick={() => setResult({ die: d, value: roll(d) })}>
            d{d}
          </button>
        ))}
      </div>
      <p className="mt-2 min-h-7 font-mono text-xl text-amber-400">
        {result && (
          <>
            {result.value}
            <span className="ml-2 text-xs text-zinc-500">
              d{result.die}{result.value === result.die ? ' — max!' : result.value === 1 && result.die === 20 ? ' — natural 1' : ''}
            </span>
          </>
        )}
      </p>
    </div>
  )
}
