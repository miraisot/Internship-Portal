import type { Stage } from '../lib/types'

const STEPS: Array<{ key: Stage; label: string }> = [
  { key: 'applied', label: 'Applied' },
  { key: 'test', label: 'Tests' },
  { key: 'interview', label: 'Interviews' },
  { key: 'pool', label: 'Talent pool' },
]

/** Horizontal progress through the selection stages. */
export default function StageTrack({ stage }: { stage: Stage }) {
  const at = STEPS.findIndex(s => s.key === stage)
  const done = stage === 'placed' ? STEPS.length : at
  return (
    <ol className="flex flex-wrap gap-2 text-xs">
      {STEPS.map((s, i) => {
        const state = i < done ? 'done' : i === done ? 'now' : 'todo'
        return (
          <li key={s.key} className={`px-2 py-1 rounded border ${
            state === 'done' ? 'border-emerald-700 text-emerald-200 bg-emerald-900/30'
            : state === 'now' ? 'border-vs-accent text-vs-text font-medium bg-vs-panel'
            : 'border-vs-border text-vs-mute'}`}>
            {i + 1}. {s.label}
          </li>
        )
      })}
    </ol>
  )
}
