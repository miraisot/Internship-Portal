// Single-series bar charts for the dashboard. One hue (the brand accent),
// value labels in text colour, a recessive baseline, and a hover tooltip.
// Each chart is its own accessible table under the hood (label + value rows).
import { useState } from 'react'

const BAR = '#1d8fd6' // vs.accent

export interface Bar { label: string; value: number; hint?: string }

/** Horizontal bars: categories with long names (stages, statuses). */
export function BarList({ data, unit }: { data: Bar[]; unit: string }) {
  const max = Math.max(1, ...data.map(d => d.value))
  return (
    <table className="w-full text-sm border-separate border-spacing-y-1">
      <tbody>
        {data.map(d => (
          <tr key={d.label} className="group" title={`${d.label}: ${d.value} ${unit}${d.hint ? ` · ${d.hint}` : ''}`}>
            <th scope="row" className="text-left font-normal text-vs-mute pr-3 whitespace-nowrap w-0 group-hover:text-vs-text">{d.label}</th>
            <td className="w-full">
              <div className="h-4 flex items-center gap-2">
                <div className="h-3 rounded-r-[4px] transition-opacity group-hover:opacity-80"
                  style={{ width: d.value ? `max(4px, ${(d.value / max) * 85}%)` : 0, background: BAR }} />
                <span className="tabular-nums text-vs-text text-xs">{d.value}</span>
              </div>
            </td>
          </tr>))}
      </tbody>
    </table>
  )
}

/** Vertical columns over time (months). */
export function Columns({ data, unit, height = 140 }: { data: Bar[]; unit: string; height?: number }) {
  const [hover, setHover] = useState<number | null>(null)
  const max = Math.max(1, ...data.map(d => d.value))
  return (
    <div className="relative">
      <div className="flex items-end gap-2 border-b border-vs-border" style={{ height }} role="table" aria-label={unit}>
        {data.map((d, i) => (
          <div key={d.label} role="row" className="flex-1 h-full flex flex-col justify-end items-center cursor-default"
            onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <span role="cell" className={`text-xs tabular-nums mb-1 ${hover === i ? 'text-vs-text' : 'text-vs-mute'}`}>{d.value || ''}</span>
            <div className="w-full max-w-[2.5rem] rounded-t-[4px]"
              style={{ height: d.value ? `max(3px, ${(d.value / max) * (height - 22)}px)` : 0, background: BAR, opacity: hover == null || hover === i ? 1 : 0.55 }} />
          </div>))}
      </div>
      <div className="flex gap-2 mt-1">
        {data.map((d, i) => <span key={d.label} role="rowheader" className={`flex-1 text-center text-xs ${hover === i ? 'text-vs-text' : 'text-vs-mute'}`}>{d.label}</span>)}
      </div>
      {hover != null && (
        <div className="absolute -top-2 right-0 text-xs bg-vs-panel border border-vs-border rounded px-2 py-1 pointer-events-none">
          {data[hover].label}: <b className="tabular-nums">{data[hover].value}</b> {unit}
        </div>)}
    </div>
  )
}
