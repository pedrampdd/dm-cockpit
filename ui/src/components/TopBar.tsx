import type { Status } from '../types'

export function TopBar({ status }: { status: Status | null }) {
  return (
    <header className="flex items-center gap-3 border-b border-zinc-800 bg-zinc-900 px-4 py-2">
      <h1 className="font-serif text-base font-semibold">
        <span className="text-amber-400">⸸</span> {status?.campaign ?? '…'}
      </h1>
      <span className="ml-auto flex items-center gap-2 text-xs text-zinc-400">
        {status && status.problems > 0 && (
          <span className="rounded-full border border-red-800 px-2 py-0.5 text-red-300">
            {status.problems} file problem{status.problems > 1 ? 's' : ''}
          </span>
        )}
        <span className="rounded-full border border-zinc-700 px-2 py-0.5">
          {status?.ai.ok ? `AI ready · ${status.ai.model}` : 'AI unavailable — check claude CLI login'}
        </span>
      </span>
    </header>
  )
}
