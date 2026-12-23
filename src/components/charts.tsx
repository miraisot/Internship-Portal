import { MouseEvent, ReactNode, useState } from 'react'
import { Link } from 'react-router-dom'

/**
 * Small HTML charts for the admin dashboard (no chart library).
 * Series colours are the validated categorical slots 1-4 in this fixed order
 * (adjacent pairs pass the colour-blindness checks); "other" is a neutral grey.
 * Text never uses a series colour: identity comes from the swatch beside it.
 */
export const SERIES = [
  { key: 'selected', label: 'Selected', color: '#257de0', ink: '#ffffff' },
  { key: 'rejected', label: 'Rejected', color: '#f47230', ink: '#191919' },
  { key: 'joined', label: 'Joined', color: '#00b894', ink: '#191919' },
  { key: 'process', label: 'In process', color: '#f2a600', ink: '#191919' },
  { key: 'other', label: 'Withdrawn / closed', color: '#c3cad8', ink: '#191919' },
] as const
export type SeriesKey = typeof SERIES[number]['key']
export type Split = Record<SeriesKey, number>
export const emptySplit = (): Split => ({ selected: 0, rejected: 0, joined: 0, process: 0, other: 0 })
const total = (s: Split) => SERIES.reduce((n, x) => n + s[x.key], 0)
const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0)

/** Follows the pointer; bind(text) goes on any mark. */
export function useTooltip() {
  const [tip, setTip] = useState<{ x: number; y: number; text: ReactNode } | null>(null)
  const bind = (text: ReactNode) => ({
    onMouseMove: (e: MouseEvent) => setTip({ x: e.clientX, y: e.clientY, text }),
    onMouseLeave: () => setTip(null),
  })
  const node = tip && (
    <div className="pointer-events-none fixed z-50 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
      style={{ left: tip.x + 14, top: tip.y + 14 }}>{tip.text}</div>
  )
  return { bind, node }
}

export function Legend({ split, keys, linkOf }: { split?: Split; keys: SeriesKey[]; linkOf?: (k: SeriesKey) => string | undefined }) {
  const t = split ? total(split) : 0
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-[13px]">
      {SERIES.filter(s => keys.includes(s.key)).map(s => (
        <li key={s.key} className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-[3px]" style={{ background: s.color }} />
          {linkOf?.(s.key) ? <Link to={linkOf(s.key)!} className="hover:text-vs-accent hover:underline">{s.label}</Link> : <span>{s.label}</span>}
          {split && <span className="text-vs-mute tabular-nums">{split[s.key]} · {pct(split[s.key], t)}%</span>}
        </li>
      ))}
    </ul>
  )
}

/** One whole split into parts: a tall segmented bar, share printed inside when it fits. */
export function SegmentedBar({ split, name }: { split: Split; name: string }) {
  const { bind, node } = useTooltip()
  const t = total(split)
  if (!t) return <div className="h-7 rounded bg-vs-panel" aria-label={`${name}: no candidates yet`} />
  return (
    <div className="flex gap-[2px] h-7" role="img"
      aria-label={`${name}: ${SERIES.filter(s => split[s.key]).map(s => `${s.label} ${split[s.key]} (${pct(split[s.key], t)}%)`).join(', ')}`}>
      {SERIES.filter(s => split[s.key] > 0).map(s => {
        const share = pct(split[s.key], t)
        return (
          <div key={s.key} className="h-full rounded flex items-center px-2 text-xs font-semibold overflow-visible"
            style={{ width: `${(split[s.key] / t) * 100}%`, background: s.color, color: s.ink }}
            {...bind(<><b>{s.label}</b> · {split[s.key]} of {t} ({share}%)</>)}>
            {share >= 9 ? `${Math.round(share)}%` : ''}
          </div>
        )
      })}
      {node}
    </div>
  )
}

/** Vertical columns, one series. Value on the cap; hover for the detail. */
export function ColumnChart({ data, label }: { data: Array<{ label: string; value: number; hint?: string }>; label: string }) {
  const { bind, node } = useTooltip()
  const max = Math.max(1, ...data.map(d => d.value))
  const step = Math.max(1, Math.ceil(max / 3))
  const top = step * 3
  return (
    <div role="img" aria-label={`${label}: ${data.map(d => `${d.label} ${d.value}`).join(', ')}`}>
      <div className="relative h-40">
        {[0, 1, 2, 3].map(i => (
          <div key={i} className="absolute left-8 right-0 border-t border-vs-border/70" style={{ bottom: `${(i / 3) * 100}%` }}>
            <span className="absolute -left-8 -top-2 w-6 text-right text-[11px] text-vs-mute tabular-nums">{step * i}</span>
          </div>
        ))}
        <div className="absolute left-8 right-0 inset-y-0 flex items-end justify-around">
          {data.map(d => (
            <div key={d.label} className="relative h-full flex flex-col justify-end items-center px-2 cursor-default" {...bind(d.hint ?? `${d.label}: ${d.value}`)}>
              <span className="text-[11px] font-medium tabular-nums mb-1">{d.value || ''}</span>
              <div className="w-6 rounded-t-[4px]" style={{ height: `${(d.value / top) * 100}%`, background: SERIES[0].color }} />
            </div>
          ))}
        </div>
      </div>
      <div className="ml-8 flex justify-around mt-1.5">
        {data.map(d => <span key={d.label} className="text-[11px] text-vs-mute">{d.label}</span>)}
      </div>
      {node}
    </div>
  )
}

/** Horizontal bars on one shared scale (0 to `of`); each row opens the matching list. */
export function BarLinks({ rows, of }: { rows: Array<{ id: string; label: string; value: number; to: string }>; of: number }) {
  const { bind, node } = useTooltip()
  return (
    <div>
    <ul className="-mx-2">
      {rows.map(r => (
        <li key={r.id}>
          <Link to={r.to} className="grid grid-cols-[6.5rem_1fr_4.5rem] sm:grid-cols-[11rem_1fr_5.5rem] items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-vs-panel/60"
            {...bind(<><b>{r.label}</b> · {r.value} of {of} ({pct(r.value, of)}%)</>)}>
            <span className="text-[13px]">{r.label}</span>
            <span className="h-4 bg-vs-panel rounded-r-[4px]" aria-hidden="true">
              <span className="block h-full rounded-r-[4px]" style={{ width: `${of ? (r.value / of) * 100 : 0}%`, background: SERIES[0].color }} />
            </span>
            <span className="text-right text-[13px] tabular-nums"><b className="font-semibold">{r.value}</b> <span className="text-vs-mute text-xs">{Math.round(pct(r.value, of))}%</span></span>
          </Link>
        </li>
      ))}
    </ul>
    {node}
    </div>
  )
}

/** Horizontal stacked bars, one row per item, total at the bar end. */
export function StackedRows({ rows }: { rows: Array<{ id: string; label: string; sub?: string; split: Split; to?: string }> }) {
  const { bind, node } = useTooltip()
  const max = Math.max(1, ...rows.map(r => total(r.split)))
  return (
    <div className="space-y-2.5">
      {rows.map(r => {
        const t = total(r.split)
        return (
          <div key={r.id} className="grid grid-cols-[minmax(7rem,14rem)_1fr] items-center gap-3">
            <div className="min-w-0">
              <div className="text-[13px] font-medium truncate" title={r.label}>{r.to ? <Link to={r.to} className="hover:text-vs-accent hover:underline">{r.label}</Link> : r.label}</div>
              {r.sub && <div className="text-[11px] text-vs-mute truncate">{r.sub}</div>}
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex gap-[2px] h-5" style={{ width: `${(t / max) * 88}%` }}>
                {SERIES.filter(s => r.split[s.key] > 0).map((s, i, arr) => (
                  <div key={s.key} className={`h-full ${i === arr.length - 1 ? 'rounded-r-[4px]' : ''}`}
                    style={{ width: `${(r.split[s.key] / t) * 100}%`, background: s.color }}
                    {...bind(<><b>{r.label}</b> · {s.label}: {r.split[s.key]} of {t}</>)} />
                ))}
              </div>
              <span className="text-xs font-medium tabular-nums">{t}</span>
            </div>
          </div>
        )
      })}
      {node}
    </div>
  )
}
