import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useStudentData, fmtDate } from '../../lib/useStudentData'
import type { Position, PositionApplication } from '../../lib/types'

export default function Positions() {
  const { profile, applications, loading } = useStudentData()
  const [positions, setPositions] = useState<Position[]>([])
  const [mine, setMine] = useState<PositionApplication[]>([])
  const [msg, setMsg] = useState<string | null>(null)

  async function load() {
    const [p, m] = await Promise.all([
      supabase.from('ip_positions').select('*').order('created_at', { ascending: false }),
      supabase.from('ip_position_applications').select('*'),
    ])
    setPositions((p.data as Position[]) ?? []); setMine((m.data as PositionApplication[]) ?? [])
  }
  useEffect(() => { load() }, [])

  if (loading) return <p className="text-vs-mute">Loading…</p>
  const today = new Date().toISOString().slice(0, 10)
  const inPool = applications.some(a => a.stage === 'pool' && (a.pool_until ?? '') >= today)

  async function apply(id: string) {
    setMsg(null)
    const { error } = await supabase.from('ip_position_applications').insert({ position_id: id, email: profile!.email.toLowerCase() })
    if (error) setMsg(error.message); else load()
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="text-lg font-semibold">Open positions</h1>
        {!inPool && <span className="text-sm text-vs-mute">Only students in the talent pool can apply. Clear a selection cycle to join.</span>}
      </div>
      {msg && <p className="text-sm text-rose-300">{msg}</p>}
      {positions.length === 0 && <p className="text-vs-mute text-sm">No open positions right now.</p>}
      <div className="grid md:grid-cols-2 gap-4">
        {positions.map(p => {
          const applied = mine.find(m => m.position_id === p.id)
          const closed = p.apply_by != null && p.apply_by < today
          return (
            <article key={p.id} className="card space-y-2">
              <div className="flex items-start gap-2">
                <div><h2 className="font-semibold">{p.role}</h2><p className="text-sm text-vs-mute">{p.company}</p></div>
                {applied && <span className="pill-info ml-auto capitalize">{applied.status}</span>}
              </div>
              <p className="text-xs text-vs-mute">{[p.location, p.stipend, p.apply_by && `Apply by ${fmtDate(p.apply_by)}`].filter(Boolean).join(' · ')}</p>
              {p.description && <p className="text-sm whitespace-pre-line">{p.description}</p>}
              {!applied && <button className="btn" disabled={!inPool || closed} onClick={() => apply(p.id)}>{closed ? 'Closed' : 'Apply'}</button>}
            </article>
          )
        })}
      </div>
    </div>
  )
}
