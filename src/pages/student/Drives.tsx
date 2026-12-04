import { useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useStudentData, fmtDate, fmtDateTime } from '../../lib/useStudentData'
import { driveProgress, type DriveProgress } from '../../lib/pipeline'
import { DRIVE_MODE_LABELS, ROUND_KIND_LABELS, ROUND_RESULT_LABELS, type Position, type RoundResultValue } from '../../lib/types'

const pill: Record<DriveProgress['tone'], string> = { ok: 'pill-ok', bad: 'pill-bad', info: 'pill-info', warn: 'pill-warn', mute: 'pill-mute' }
const resPill: Record<RoundResultValue, string> = { pending: 'pill-mute', shortlisted: 'pill-ok', not_shortlisted: 'pill-bad', absent: 'pill-bad' }

export default function Drives() {
  const { profile, record, applications, positions, positionApps, rounds, results, loading, reload } = useStudentData()
  const [msg, setMsg] = useState<string | null>(null)
  if (loading) return <p className="text-vs-mute">Loading…</p>

  const today = new Date().toISOString().slice(0, 10)
  const inPool = applications.some(a => a.stage === 'pool' && (a.pool_until ?? '') >= today)
  const mine = positionApps.map(pa => {
    const p = positions.find(x => x.id === pa.position_id)
    return p ? driveProgress(p, pa, rounds, results) : null
  }).filter((d): d is DriveProgress => !!d)
  const ended = (p: Position) => p.drive_stage === 'cancelled' || p.drive_stage === 'completed'
  const open = positions.filter(p => p.status === 'open' && p.hiring_status === 'active' && !ended(p) && !positionApps.some(a => a.position_id === p.id))

  /** Why this student can't apply, or null if they can. Same rule as the database:
   *  talent-pool students may apply to any open drive; others need its criteria. */
  function blocker(p: Position): string | null {
    if (p.apply_by && p.apply_by < today) return 'Applications closed'
    if (inPool) return null
    if (p.pool_only) return 'Talent pool students only'
    if (p.min_cgpa != null && (record?.cgpa ?? 0) < p.min_cgpa) return `Needs CGPA ${p.min_cgpa}+`
    if (p.max_backlogs != null && (record?.backlogs ?? 0) > p.max_backlogs) return `Max ${p.max_backlogs} backlogs`
    if (p.batches.length && !p.batches.includes(record?.batch ?? '')) return `Batches ${p.batches.join(', ')} only`
    return null
  }

  async function apply(id: string) {
    setMsg(null)
    const { error } = await supabase.from('ip_position_applications').insert({ position_id: id, email: profile!.email.toLowerCase() })
    if (error) setMsg(error.message); else reload()
  }

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h1 className="text-lg font-semibold">My hiring pipeline</h1>
        {mine.length === 0 && <p className="text-sm text-vs-mute">You haven't applied to any company yet.</p>}
        {mine.map(d => (
          <article key={d.application.id} className="card space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <div><h2 className="font-semibold">{d.position.company}</h2><p className="text-sm text-vs-mute">{d.position.role}</p></div>
              <span className={`${pill[d.tone]} ml-auto`}>{d.status}</span>
              {d.position.hiring_status === 'closed' && <span className="pill-mute">Hiring closed</span>}
              {d.position.drive_stage === 'cancelled' && <span className="pill-bad">Drive cancelled</span>}
            </div>
            <p className="text-xs text-vs-mute">{d.where} · {d.rounds.length} round{d.rounds.length === 1 ? '' : 's'} · applied {fmtDate(d.application.created_at)}</p>
            {d.rounds.length > 0 && (
              <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {d.rounds.map((r, i) => {
                  const res = d.results[r.id]
                  return (
                    <li key={r.id} className="rounded border border-vs-border p-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-vs-mute">Round {i + 1}</span>
                        <span className={`${resPill[res?.result ?? 'pending']} ml-auto`}>{ROUND_RESULT_LABELS[res?.result ?? 'pending']}</span>
                      </div>
                      <div className="font-medium">{r.name || ROUND_KIND_LABELS[r.kind]}</div>
                      <div className="text-xs text-vs-mute">{ROUND_KIND_LABELS[r.kind]}{r.scheduled_at ? ` · ${fmtDateTime(r.scheduled_at)}` : ''}</div>
                      {res?.note && <div className="text-xs mt-1">{res.note}</div>}
                    </li>
                  )
                })}
              </ol>
            )}
          </article>
        ))}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Open drives</h2>
        {msg && <p className="text-sm text-rose-300">{msg}</p>}
        {open.length === 0 && <p className="text-sm text-vs-mute">No open drives right now.</p>}
        <div className="grid md:grid-cols-2 gap-4">
          {open.map(p => {
            const why = blocker(p)
            const nRounds = rounds.filter(r => r.position_id === p.id).length
            return (
              <article key={p.id} className="card space-y-2">
                <div><h3 className="font-semibold">{p.role}</h3><p className="text-sm text-vs-mute">{p.company}</p></div>
                <p className="text-xs text-vs-mute">{[p.location, p.stipend, p.apply_by && `Apply by ${fmtDate(p.apply_by)}`, nRounds && `${nRounds} rounds`].filter(Boolean).join(' · ')}</p>
                <DriveDetails p={p} />
                <p className="text-xs">{[
                  p.pool_only ? 'Talent pool only' : 'Open to eligible students',
                  p.min_cgpa != null && `CGPA ${p.min_cgpa}+`,
                  p.max_backlogs != null && `≤ ${p.max_backlogs} backlogs`,
                  p.batches.length > 0 && `Batch ${p.batches.join(', ')}`,
                ].filter(Boolean).join(' · ')}</p>
                {p.description && <p className="text-sm whitespace-pre-line">{p.description}</p>}
                <div className="flex items-center gap-2">
                  <button className="btn" disabled={!!why} onClick={() => apply(p.id)}>Apply</button>
                  {why && <span className="text-xs text-amber-200">{why}</span>}
                </div>
              </article>
            )
          })}
        </div>
      </section>
    </div>
  )
}

/** Drive details the placement team fills in (only the ones that are set). */
function DriveDetails({ p }: { p: Position }) {
  const rows: [string, string][] = [
    ['Interview date', p.interview_date ? fmtDate(p.interview_date) : ''],
    ['Mode', p.mode ? DRIVE_MODE_LABELS[p.mode] : ''],
    ['Technology', p.technology ?? ''],
    ['Openings', p.openings != null ? String(p.openings) : ''],
    ['Qualification', p.qualification ?? ''],
    ['Experience', p.experience ?? ''],
  ].filter((r): r is [string, string] => !!r[1])
  if (!rows.length) return null
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
      {rows.map(([k, v]) => <div key={k}><dt className="text-vs-mute inline">{k}: </dt><dd className="inline">{v}</dd></div>)}
    </dl>
  )
}
