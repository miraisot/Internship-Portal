import { useEffect, useMemo, useState } from 'react'
import { supabase, fetchAll } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { mean } from '../../lib/pipeline'
import CampusFilter from '../../components/CampusFilter'
import { CAMPUSES, type Campus, type Position, type PositionApplication, type Round, type RoundResult, type StudentRecord } from '../../lib/types'

type Rec = Pick<StudentRecord, 'email' | 'campus' | 'batch'>
const PLACED: PositionApplication['status'][] = ['accepted']
const SELECTED: PositionApplication['status'][] = ['offered', 'accepted']
const inr = (n: number | null) => (n == null ? '—' : `₹${Math.round(n).toLocaleString('en-IN')}`)

/** One labelled horizontal bar: a row of a table that also shows its size. */
function BarRow({ label, value, max, text, hint }: { label: string; value: number; max: number; text: string; hint?: string }) {
  const w = max > 0 ? Math.max(value > 0 ? 2 : 0, (value / max) * 100) : 0
  return (
    <div className="grid grid-cols-[minmax(6rem,12rem)_1fr_auto] gap-3 items-center text-sm py-1 group" title={hint ?? `${label}: ${text}`}>
      <span className="truncate">{label}</span>
      <div className="h-3 rounded-r bg-vs-panel"><div className="h-3 rounded-r bg-vs-accent group-hover:opacity-80" style={{ width: `${w}%` }} /></div>
      <span className="tabular-nums text-vs-text w-20 text-right">{text}</span>
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="card">
      <div className="label">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-vs-mute mt-1">{sub}</div>}
    </div>
  )
}

/** Placement analytics. College admins see their college; special admins choose. */
export default function Analytics() {
  const { staff } = useAuth()
  const [campus, setCampus] = useState<Campus | ''>(staff.super ? '' : staff.admin_campus ?? '')
  const [data, setData] = useState<{ recs: Rec[]; pos: Position[]; apps: PositionApplication[]; rounds: Round[]; results: RoundResult[] } | null>(null)
  const [drive, setDrive] = useState<string>('')
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    Promise.all([
      fetchAll<Rec>((a, b) => supabase.from('ip_student_records').select('email, campus, batch').range(a, b)),
      fetchAll<Position>((a, b) => supabase.from('ip_positions').select('*').range(a, b)),
      fetchAll<PositionApplication>((a, b) => supabase.from('ip_position_applications').select('*').range(a, b)),
      fetchAll<Round>((a, b) => supabase.from('ip_rounds').select('*').order('seq').range(a, b)),
      fetchAll<RoundResult>((a, b) => supabase.from('ip_round_results').select('*').range(a, b)),
    ]).then(([recs, pos, apps, rounds, results]) => setData({ recs, pos, apps, rounds, results }))
      .catch(e => setErr((e as Error).message))
  }, [])

  const a = useMemo(() => {
    if (!data) return null
    const campusOf = new Map(data.recs.map(r => [r.email.toLowerCase(), r.campus]))
    const inScope = (email: string) => !campus || campusOf.get(email.toLowerCase()) === campus
    const apps = data.apps.filter(x => inScope(x.email))
    const posById = new Map(data.pos.map(p => [p.id, p]))

    // Placed % by campus (students with an accepted offer / students on record)
    const byCampus = (staff.super && !campus ? CAMPUSES : [campus || staff.admin_campus].filter(Boolean) as Campus[]).map(c => {
      const students = data.recs.filter(r => r.campus === c).length
      const placed = new Set(data.apps.filter(x => PLACED.includes(x.status) && campusOf.get(x.email.toLowerCase()) === c).map(x => x.email.toLowerCase())).size
      return { c, students, placed, pct: students ? Math.round((placed / students) * 1000) / 10 : 0 }
    })

    // Company-wise selections (offered or accepted)
    const byCompany = new Map<string, number>()
    for (const x of apps.filter(x => SELECTED.includes(x.status))) {
      const co = posById.get(x.position_id)?.company ?? '—'
      byCompany.set(co, (byCompany.get(co) ?? 0) + 1)
    }
    const companies = [...byCompany.entries()].sort((p, q) => q[1] - p[1])

    // Average stipend over accepted placements (₹/month entered on the drive)
    const stipends = apps.filter(x => PLACED.includes(x.status)).map(x => posById.get(x.position_id)?.stipend_amount ?? null)
    const drives = data.pos.filter(p => !campus || !p.campuses.length || p.campuses.includes(campus))

    return {
      byCampus, companies, avgStipend: mean(stipends), stipendCount: stipends.filter(s => s != null).length,
      placedTotal: new Set(apps.filter(x => PLACED.includes(x.status)).map(x => x.email.toLowerCase())).size,
      applicants: new Set(apps.map(x => x.email.toLowerCase())).size,
      activeDrives: drives.filter(p => p.hiring_status === 'active').length,
      drives, apps, inScope,
    }
  }, [data, campus, staff])

  if (err) return <p className="text-rose-300 text-sm">{err}</p>
  if (!a || !data) return <p className="text-vs-mute">Loading…</p>

  // Round-wise drop-off for one drive: how many cleared each round
  const d = a.drives.find(p => p.id === drive) ?? a.drives.find(p => data.rounds.some(r => r.position_id === p.id))
  const dApps = d ? a.apps.filter(x => x.position_id === d.id) : []
  const dRounds = d ? data.rounds.filter(r => r.position_id === d.id) : []
  const funnel = [{ label: 'Applied', n: dApps.length }, ...dRounds.map((r, i) => ({
    label: `R${i + 1} ${r.name || r.kind.replace('_', ' ')}`,
    n: data.results.filter(x => x.round_id === r.id && x.result === 'shortlisted' && a.inScope(x.email)).length,
  }))]
  const maxCompany = Math.max(1, ...a.companies.map(c => c[1]))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold">Placement analytics</h1>
        {staff.super && <span className="ml-auto"><CampusFilter value={campus} onChange={setCampus} /></span>}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="Students placed" value={String(a.placedTotal)} sub={`of ${a.applicants} who applied to a drive`} />
        <Stat label="Average stipend" value={inr(a.avgStipend)} sub={a.stipendCount ? `per month, ${a.stipendCount} placements` : 'enter ₹/month on drives'} />
        <Stat label="Companies selecting" value={String(a.companies.length)} />
        <Stat label="Drives hiring now" value={String(a.activeDrives)} />
      </div>

      <section className="card">
        <h2 className="font-semibold">Placed % by campus</h2>
        <p className="text-xs text-vs-mute mb-3">Students with an accepted offer, out of students on record.</p>
        {a.byCampus.map(c => <BarRow key={c.c} label={c.c} value={c.pct} max={100} text={`${c.pct}%`} hint={`${c.c}: ${c.placed} of ${c.students} placed`} />)}
      </section>

      <section className="card">
        <h2 className="font-semibold mb-3">Company-wise selections</h2>
        {a.companies.length === 0 ? <p className="text-sm text-vs-mute">No offers yet.</p>
          : a.companies.map(([co, n]) => <BarRow key={co} label={co} value={n} max={maxCompany} text={String(n)} hint={`${co}: ${n} offered or accepted`} />)}
      </section>

      <section className="card">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <h2 className="font-semibold">Round-wise drop-off</h2>
          <select className="input max-w-sm ml-auto" value={d?.id ?? ''} onChange={e => setDrive(e.target.value)}>
            {a.drives.length === 0 && <option value="">No drives</option>}
            {a.drives.map(p => <option key={p.id} value={p.id}>{p.company} · {p.role}</option>)}
          </select>
        </div>
        {!d || dRounds.length === 0 ? <p className="text-sm text-vs-mute">This drive has no rounds yet.</p>
          : funnel.map((f, i) => {
            const prev = i ? funnel[i - 1].n : f.n
            const drop = i && prev ? Math.round(((prev - f.n) / prev) * 100) : 0
            return <BarRow key={f.label} label={f.label} value={f.n} max={Math.max(1, funnel[0].n)} text={String(f.n)}
              hint={i ? `${f.label}: ${f.n} cleared (${drop}% dropped from previous step)` : `${f.n} applied`} />
          })}
      </section>
    </div>
  )
}
