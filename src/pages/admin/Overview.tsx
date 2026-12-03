import { Fragment, useEffect, useMemo, useState } from 'react'
import { supabase, fetchAll } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { buildSnapshot, mean, type Snapshot } from '../../lib/pipeline'
import { POLICY } from '../../lib/policy'
import SnapshotBar from '../../components/SnapshotBar'
import {
  CAMPUSES, GENDER_LABELS, RESIDENCE_LABELS, TERMS, termLabel,
  type Application, type Campus, type Cycle, type ExceptionClaim, type Marks, type Position, type PositionApplication,
  type Round, type RoundResult, type StudentDocument, type StudentProfile, type StudentRecord,
} from '../../lib/types'

interface Loaded {
  records: StudentRecord[]; apps: Application[]; excs: ExceptionClaim[]; cycles: Cycle[]; positions: Position[]
  posApps: PositionApplication[]; rounds: Round[]; results: RoundResult[]; docs: StudentDocument[]; marks: Marks[]; personal: StudentProfile[]
}
const all = <T,>(table: string, cols = '*') => fetchAll<T>((a, b) => supabase.from(table).select(cols).range(a, b))
const byEmail = <T extends { email: string }>(rows: T[]) => {
  const m = new Map<string, T[]>()
  for (const r of rows) { const k = r.email.toLowerCase(); m.set(k, [...(m.get(k) ?? []), r]) }
  return m
}

/**
 * Every student's quick snapshot, by campus and batch. Nothing is shown until
 * a campus (special admins) and a batch are picked. College admins only ever
 * get their own campus (the database enforces this too).
 */
export default function Overview() {
  const { staff } = useAuth()
  const fixed = staff.super ? null : staff.admin_campus
  const [campus, setCampus] = useState<Campus | ''>(fixed ?? '')
  const [batch, setBatch] = useState('')
  const [d, setD] = useState<Loaded | null>(null)
  const [loading, setLoading] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [q, setQ] = useState('')

  useEffect(() => {
    if (!campus) { setD(null); return }
    setLoading(true); setErr(null); setBatch('')
    Promise.all([
      fetchAll<StudentRecord>((a, b) => supabase.from('ip_student_records').select('*').eq('campus', campus).order('name').range(a, b)),
      all<Application>('ip_applications'), all<ExceptionClaim>('ip_exceptions'), all<Cycle>('ip_cycles'),
      all<Position>('ip_positions'), all<PositionApplication>('ip_position_applications'), all<Round>('ip_rounds'),
      all<RoundResult>('ip_round_results'), all<StudentDocument>('ip_documents'), all<Marks>('ip_marks'), all<StudentProfile>('ip_student_profiles'),
    ]).then(([records, apps, excs, cycles, positions, posApps, rounds, results, docs, marks, personal]) =>
      setD({ records, apps, excs, cycles: cycles.filter(c => c.campus === campus), positions, posApps, rounds, results, docs, marks, personal }))
      .catch(e => setErr((e as Error).message))
      .finally(() => setLoading(false))
  }, [campus])

  // Per-student snapshots for the chosen campus
  const snaps = useMemo(() => {
    if (!d) return new Map<string, Snapshot>()
    const [a, x, pa, rr, dc, mk] = [byEmail(d.apps), byEmail(d.excs), byEmail(d.posApps), byEmail(d.results), byEmail(d.docs), byEmail(d.marks)]
    return new Map(d.records.map(r => {
      const e = r.email.toLowerCase()
      return [e, buildSnapshot({
        record: r, campus: r.campus, applications: a.get(e) ?? [], exceptions: x.get(e) ?? [], cycles: d.cycles,
        positions: d.positions, positionApps: pa.get(e) ?? [], rounds: d.rounds, results: rr.get(e) ?? [], documents: dc.get(e) ?? [], marks: mk.get(e) ?? [],
      })]
    }))
  }, [d])

  const batches = useMemo(() => {
    if (!d) return []
    const groups = new Map<string, StudentRecord[]>()
    for (const r of d.records) { const b = r.batch || '(no batch)'; groups.set(b, [...(groups.get(b) ?? []), r]) }
    return [...groups.entries()].sort(([p], [q]) => p.localeCompare(q)).map(([b, rs]) => {
      const s = rs.map(r => snaps.get(r.email.toLowerCase())!)
      return {
        batch: b, count: rs.length, attendance: mean(rs.map(r => r.attendance_pct)),
        below: rs.filter(r => (r.attendance_pct ?? 0) < POLICY.minAttendancePct).length,
        cgpa: mean(rs.map(r => r.cgpa)), eligible: s.filter(x => x.eligible).length,
        inPipeline: s.filter(x => x.activeDrives.length > 0).length,
        placed: s.filter(x => x.drives.some(dr => dr.application.status === 'accepted')).length,
      }
    })
  }, [d, snaps])

  const students = d && batch ? d.records.filter(r => (r.batch || '(no batch)') === batch)
    .filter(r => !q || `${r.name} ${r.email} ${r.uid}`.toLowerCase().includes(q.toLowerCase())) : []
  const personalOf = (e: string) => d?.personal.find(p => p.email.toLowerCase() === e)

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3">
        <h1 className="text-lg font-semibold mr-auto">Student snapshot</h1>
        <div><label className="label">Campus</label>
          {fixed ? <p className="text-sm py-1">{fixed}</p> : (
            <select className="input min-w-[10rem]" value={campus} onChange={e => setCampus(e.target.value as Campus | '')}>
              <option value="">Choose campus…</option>{CAMPUSES.map(c => <option key={c}>{c}</option>)}</select>)}</div>
        <div><label className="label">Batch</label>
          <select className="input min-w-[10rem]" value={batch} onChange={e => setBatch(e.target.value)} disabled={!d}>
            <option value="">Choose batch…</option>{batches.map(b => <option key={b.batch}>{b.batch}</option>)}</select></div>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      {!campus && <p className="text-sm text-vs-mute">Pick a campus to see its batches.</p>}
      {loading && <p className="text-sm text-vs-mute">Loading…</p>}

      {d && !loading && (
        <section className="card overflow-auto">
          <h2 className="font-semibold mb-3">{campus}: batch-wise overview</h2>
          {batches.length === 0 ? <p className="text-sm text-vs-mute">No student records for this campus.</p> : (
            <table className="table min-w-[760px]">
              <thead><tr><th>Batch</th><th>Students</th><th>Avg attendance</th><th>Below {POLICY.minAttendancePct}%</th><th>Avg CGPA</th><th>Eligible</th><th>In a drive</th><th>Placed</th></tr></thead>
              <tbody>{batches.map(b => (
                <tr key={b.batch} className={`cursor-pointer ${batch === b.batch ? 'bg-vs-panel' : 'hover:bg-vs-panel/50'}`} onClick={() => setBatch(b.batch)}>
                  <td className="font-medium">{b.batch}</td><td>{b.count}</td>
                  <td className={b.attendance != null && b.attendance < POLICY.minAttendancePct ? 'text-rose-200' : ''}>{b.attendance ?? '—'}%</td>
                  <td>{b.below}</td><td>{b.cgpa ?? '—'}</td><td>{b.eligible}</td><td>{b.inPipeline}</td><td>{b.placed}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      )}

      {d && batch && (
        <section className="card space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">{campus} · {batch} ({students.length})</h2>
            <input className="input max-w-xs ml-auto" placeholder="Search name, email, UID" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <div className="overflow-auto"><table className="table min-w-[860px]">
            <thead><tr><th>Student</th><th>Attendance</th><th>CGPA</th><th>Eligible</th><th>Selection cycle</th><th>Hiring pipeline</th><th>Approvals</th></tr></thead>
            <tbody>{students.map(r => {
              const e = r.email.toLowerCase(); const s = snaps.get(e)!; const isOpen = open === e
              return (
                <Fragment key={e}>
                  <tr className="cursor-pointer hover:bg-vs-panel/50" onClick={() => setOpen(isOpen ? null : e)}>
                    <td>{isOpen ? '▾' : '▸'} {r.name ?? e}<div className="text-xs text-vs-mute">{e}{r.uid ? ` · ${r.uid}` : ''}</div></td>
                    <td className={(r.attendance_pct ?? 0) < POLICY.minAttendancePct ? 'text-rose-200' : ''}>{r.attendance_pct ?? '—'}%</td>
                    <td>{r.cgpa ?? '—'}</td>
                    <td>{s.eligible ? <span className="pill-ok">Yes</span> : <span className="pill-bad" title={s.failedRules.join('; ')}>No</span>}</td>
                    <td className="text-xs">{s.cycleStage ?? '—'}</td>
                    <td className="text-xs">{s.activeDrives.length ? s.activeDrives.map(x => `${x.position.company}: ${x.status}`).join('; ') : '—'}</td>
                    <td className="text-xs">{s.pendingApprovals ? <span className="pill-warn">{s.pendingApprovals} pending</span> : s.resumeApproved ? 'Resume ✓' : '—'}</td>
                  </tr>
                  {isOpen && (
                    <tr><td colSpan={7} className="bg-vs-bg/40">
                      <StudentDetail r={r} s={s} personal={personalOf(e)} marks={d.marks.filter(m => m.email.toLowerCase() === e)} />
                    </td></tr>
                  )}
                </Fragment>
              )
            })}</tbody>
          </table></div>
        </section>
      )}
    </div>
  )
}

function StudentDetail({ r, s, personal, marks }: { r: StudentRecord; s: Snapshot; personal?: StudentProfile; marks: Marks[] }) {
  return (
    <div className="space-y-3 py-2">
      <SnapshotBar s={s} compact />
      <div className="grid md:grid-cols-3 gap-4 text-sm">
        <div><div className="label">Academic</div>
          <p>{[r.branch, r.year && `Year ${r.year}`, r.semester && `Sem ${r.semester}`].filter(Boolean).join(' · ') || '—'}</p>
          <p className="text-xs text-vs-mute">SGPA {r.last_sem_sgpa ?? '—'} · backlogs {r.backlogs}</p>
          {s.failedRules.length > 0 && <p className="text-xs text-amber-200 mt-1">Not eligible: {s.failedRules.join('; ')}</p>}</div>
        <div><div className="label">Personal (staff only)</div>
          {personal ? <>
            <p>{[personal.gender && GENDER_LABELS[personal.gender], personal.residence && RESIDENCE_LABELS[personal.residence]].filter(Boolean).join(' · ') || '—'}</p>
            <p className="text-xs">{personal.mobile || 'No mobile'}{personal.locked ? ' · verified' : ''}</p>
            <p className="text-xs text-vs-mute whitespace-pre-line">{personal.address}</p>
          </> : <p className="text-vs-mute">Not filled in</p>}</div>
        <div><div className="label">Marks</div>
          <p className="text-xs">{TERMS.map(t => { const m = marks.find(x => x.term === t); return m?.score != null ? `${termLabel(t)}: ${m.score}${m.status === 'pending' ? '*' : ''}` : null }).filter(Boolean).join(' · ') || '—'}</p>
          {marks.some(m => m.status === 'pending') && <p className="text-xs text-vs-mute">* awaiting approval</p>}</div>
      </div>
      {s.drives.length > 0 && (
        <div><div className="label">Drives</div>
          <ul className="text-xs space-y-0.5">{s.drives.map(x => <li key={x.application.id}><b>{x.position.company}</b> ({x.position.role}): {x.where} · {x.status}</li>)}</ul></div>
      )}
    </div>
  )
}
