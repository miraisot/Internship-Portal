import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAdminCampus } from '../../lib/adminCampus'
import { parseStudentFile, templateCsv, TEMPLATE_COLUMNS, type ParseResult } from '../../lib/excel'
import { canApplyToDrives, checkEligibility, DRIVE_RULE } from '../../lib/eligibility'
import { POLICY } from '../../lib/policy'
import { useUrlFilters } from '../../lib/useUrlFilters'
import { fmtDate } from '../../lib/useStudentData'
import type { Application, ExceptionClaim, StudentRecord } from '../../lib/types'
import MarksImport from '../../components/MarksImport'
import StudentUidUpdate from '../../components/StudentUidUpdate'
import { fetchAll } from '../../lib/supabase'
import { groupStudents } from '../../lib/studentGroups'

/** Drives check attendance and CGPA only; a selection cycle checks more (year, backlogs, conduct, active application). */
const ELIGIBILITY = { drive: true, 'drive-not': false, cycle: true, 'cycle-not': false }

export default function Students() {
  const { profile, staff } = useAuth()
  const { campus, studentInView } = useAdminCampus()
  const [records, setRecords] = useState<StudentRecord[]>([])
  const [apps, setApps] = useState<Application[]>([])
  const [excs, setExcs] = useState<ExceptionClaim[]>([])
  const [parsed, setParsed] = useState<ParseResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [q, setQ] = useState('')
  const url = useUrlFilters()
  const only = url.pick('eligible', ELIGIBILITY)
  const byCycle = only.startsWith('cycle')
  const list = useRef<HTMLElement>(null)
  const [jump, setJump] = useState(!!only)
  const [who, setWho] = useState<'current' | 'others' | 'all'>('current')
  const [pickedBatch, setPickedBatch] = useState('')

  async function load() {
    try {
      const [r, a, e] = await Promise.all([
        fetchAll<StudentRecord>((x, y) => supabase.from('ip_student_records').select('*').order('email').range(x, y)),
        fetchAll<Application>((x, y) => supabase.from('ip_applications').select('*').range(x, y)),
        fetchAll<ExceptionClaim>((x, y) => supabase.from('ip_exceptions').select('*').range(x, y)),
      ])
      setRecords(r); setApps(a); setExcs(e)
    } catch (x) { setMsg((x as Error).message) }
  }
  useEffect(() => { load() }, [])
  // Opened from a dashboard number: go straight to the list, below the import tools
  useEffect(() => { if (jump && records.length) { list.current?.scrollIntoView(); setJump(false) } }, [jump, records])

  async function onFile(f: File | undefined) {
    if (!f) return
    setMsg(null)
    try {
      const res = await parseStudentFile(f)
      // Admins of some colleges: other colleges' rows are skipped. A blank college
      // becomes theirs when they have one; with several it is rejected (we can't guess).
      const mine = staff.admin_campuses
      if (!staff.super) {
        const ok = (c: string | null | undefined) => (c ? (mine as string[]).includes(c) : mine.length === 1)
        const skipped = res.rows.filter(r => !ok(r.campus))
        res.rows = res.rows.filter(r => ok(r.campus)).map(r => ({ ...r, campus: r.campus ?? mine[0] }))
        const blank = skipped.filter(r => !r.campus).length
        if (skipped.length - blank) res.errors.push(`${skipped.length - blank} rows belong to a college you don't manage and were skipped.`)
        if (blank) res.errors.push(`${blank} rows have no college and were skipped: fill in the campus column.`)
      }
      // Students are identified by Student ID: never give an ID to a second email, never change a record's ID
      const byEmail = new Map(records.map(r => [r.email.toLowerCase(), r]))
      const byUid = new Map<string, StudentRecord[]>()
      for (const r of records) { const u = r.uid?.trim(); if (u) byUid.set(u, [...(byUid.get(u) ?? []), r]) }
      res.rows = res.rows.filter(r => {
        const uid = r.uid?.trim(), old = byEmail.get(r.email)
        if (uid && old?.uid?.trim() && old.uid.trim() !== uid) { res.errors.push(`${r.email}: has Student ID ${old.uid} in the portal, not ${uid}. Skipped.`); return false }
        const owners = uid ? byUid.get(uid) ?? [] : []
        if (owners.length && !owners.some(o => o.email.toLowerCase() === r.email)) { res.errors.push(`${r.email}: Student ID ${uid} already belongs to ${owners[0].name ?? owners[0].email}. Skipped.`); return false }
        return true
      })
      setParsed(res)
    } catch (e) { setMsg(`Could not read file: ${(e as Error).message}`) }
  }

  async function importRows() {
    if (!parsed?.rows.length) return
    setBusy(true)
    const rows = parsed.rows.map(r => ({ ...r, imported_at: new Date().toISOString(), imported_by: profile!.id }))
    // Rows with the same filled columns go together: a bulk upsert sets a column missing from a row to null
    const groups = new Map<string, typeof rows>()
    for (const r of rows) { const k = Object.keys(r).sort().join(','); groups.set(k, [...(groups.get(k) ?? []), r]) }
    for (const g of groups.values()) for (let i = 0; i < g.length; i += 500) {
      const { error } = await supabase.from('ip_student_records').upsert(g.slice(i, i + 500), { onConflict: 'email' })
      if (error) { setBusy(false); return setMsg(error.message) }
    }
    setBusy(false); setMsg(`Imported ${rows.length} students.`); setParsed(null); load()
  }

  function downloadTemplate() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([templateCsv()], { type: 'text/csv' }))
    a.download = 'student-records-template.csv'; a.click()
  }

  // One row per student (Student ID + college), with every email they have a record under
  const groups = useMemo(() => groupStudents(records).filter(g => studentInView(g.merged.campus)), [records, campus])
  const inWho = (g: { current: boolean }) => who === 'all' || (who === 'current') === g.current
  // Batches of the students in view, with how many are in each
  const batches = useMemo(() => {
    const n = new Map<string, number>()
    for (const g of groups) { const b = g.merged.batch?.trim(); if (b && inWho(g)) n.set(b, (n.get(b) ?? 0) + 1) }
    return [...n].sort(([a], [b]) => a.localeCompare(b))
  }, [groups, who]) // eslint-disable-line react-hooks/exhaustive-deps
  // A batch that isn't in the college now in view shows every batch, not an empty list
  const batch = batches.some(([b]) => b === pickedBatch) ? pickedBatch : ''
  const rows = useMemo(() => groups.map(g => {
    const emails = new Set(g.records.map(r => r.email.toLowerCase()))
    const res = checkEligibility(g.merged, { applications: apps.filter(a => emails.has(a.email.toLowerCase())), exceptions: excs.filter(x => emails.has(x.email.toLowerCase())) })
    const eligible = byCycle ? res.eligible : canApplyToDrives(g.merged)
    const why = byCycle ? [...res.checks.filter(c => !c.ok).map(c => c.rule), ...res.blockers]
      : res.checks.filter(c => !c.ok && (c.rule === 'Attendance' || c.rule === 'Academics')).map(c => c.rule === 'Attendance'
        ? (g.merged.attendance_pct == null ? 'Attendance not on record' : `Attendance below ${POLICY.minAttendancePct}%`)
        : (g.merged.cgpa == null ? 'CGPA not on record' : `CGPA below ${POLICY.minCgpa}`))
    return { g, r: g.merged, eligible, exception: byCycle && !!res.viaException, why }
  }).filter(({ g, r, eligible }) =>
    inWho(g) &&
    (!batch || r.batch?.trim() === batch) &&
    (!q || `${g.records.map(x => x.email).join(' ')} ${r.name ?? ''} ${r.uid ?? ''}`.toLowerCase().includes(q.toLowerCase())) &&
    (!only || ELIGIBILITY[only] === eligible))
    .sort((a, b) => (a.r.name ?? a.r.email).localeCompare(b.r.name ?? b.r.email)), [groups, apps, excs, q, only, byCycle, who, batch]) // eslint-disable-line react-hooks/exhaustive-deps
  const currentCount = groups.filter(g => g.current).length

  const eligibleCount = rows.filter(x => x.eligible).length

  return (
    <div className="space-y-6">
      <section className="card space-y-3">
        <h1 className="text-lg font-semibold">Import student records</h1>
        <p className="text-sm text-vs-mute">Upload an Excel (.xlsx) or CSV file. Columns: <code className="text-xs">{TEMPLATE_COLUMNS.join(', ')}</code>. Common header names (e.g. "Attendance %", "Roll No") are matched automatically. Use this to add new students (email is their login); existing ones are matched by email, only filled cells change, and a Student ID that belongs to another record is skipped. To update students by Student ID, use the section below.</p>
        <div className="flex flex-wrap gap-2 items-center">
          <input type="file" accept=".xlsx,.csv" onChange={e => onFile(e.target.files?.[0])} className="text-sm" />
          <button className="btn-ghost" onClick={downloadTemplate}>Download template</button>
        </div>
        {parsed && (
          <div className="space-y-2 text-sm">
            <p><b>{parsed.rows.length}</b> students ready to import.</p>
            {parsed.unmatchedHeaders.length > 0 && <p className="text-amber-200">Ignored columns: {parsed.unmatchedHeaders.join(', ')}</p>}
            {parsed.errors.length > 0 && <ul className="text-rose-300 max-h-32 overflow-auto">{parsed.errors.map(e => <li key={e}>{e}</li>)}</ul>}
            <div className="flex gap-2"><button className="btn" disabled={busy || !parsed.rows.length} onClick={importRows}>{busy ? 'Importing…' : 'Import'}</button>
              <button className="btn-ghost" onClick={() => setParsed(null)}>Cancel</button></div>
          </div>
        )}
        {msg && <p className="text-sm text-amber-200">{msg}</p>}
      </section>

      <StudentUidUpdate records={records} onDone={load} />

      <MarksImport />

      <section ref={list} className="card space-y-3 scroll-mt-28">
        <div className="flex flex-wrap gap-2 items-center">
          <h2 className="font-semibold mr-2">Students ({rows.length})</h2>
          <span className="pill-ok">{eligibleCount} eligible in view</span>
          <input className="input max-w-xs ml-auto" placeholder="Search email, name, UID" value={q} onChange={e => setQ(e.target.value)} />
          <select className="input max-w-[14rem]" value={who} onChange={e => setWho(e.target.value as typeof who)} aria-label="Which students">
            <option value="current">Current students ({currentCount})</option>
            <option value="others">Others: not on attendance ({groups.length - currentCount})</option>
            <option value="all">All ({groups.length})</option>
          </select>
          <select className="input max-w-[12rem]" value={batch} onChange={e => setPickedBatch(e.target.value)} aria-label="Batch">
            <option value="">All batches</option>
            {batches.map(([b, n]) => <option key={b} value={b}>{b} ({n})</option>)}
          </select>
          <select className="input max-w-[14rem]" aria-label="Eligibility" value={only} onChange={e => url.set('eligible', e.target.value)}>
            <option value="">Eligible or not</option>
            <optgroup label="Company drives"><option value="drive">Eligible for drives</option><option value="drive-not">Not eligible for drives</option></optgroup>
            <optgroup label="Selection cycle"><option value="cycle">Eligible for cycle</option><option value="cycle-not">Not eligible for cycle</option></optgroup>
          </select>
        </div>
        <p className="text-xs text-vs-mute">{byCycle ? `Eligible for a selection cycle: ${DRIVE_RULE}, second year or above, no backlog or recent conduct case, and no active application.` : `Eligible for company drives: ${DRIVE_RULE}.`}</p>
        <div className="overflow-auto">
          <table className="table min-w-[800px]">
            <thead><tr><th>Student</th><th>College</th><th>Batch</th><th>Year</th><th>Attend.</th><th>CGPA / SGPA</th><th>Backlogs</th><th>Eligible</th><th>Why not</th></tr></thead>
            <tbody>{rows.map(({ g, r, eligible, exception, why }) => (
              <tr key={g.key}>
                <td>{r.name ?? '—'}<div className="text-xs text-vs-mute">{r.uid ? `Student ID ${r.uid}` : <span className="text-amber-600">No Student ID</span>}</div>
                  {g.records.map(x => <div key={x.email} className="text-xs text-vs-mute">{x.email}</div>)}
                  {g.records.length > 1 && <div className="text-[11px] text-amber-600">{g.records.length} logins (emails) for this student</div>}</td>
                <td>{r.campus ?? <span className="text-vs-mute text-xs">from profile</span>}</td>
                <td>{r.batch ?? '—'}</td><td>{r.year ?? '—'}</td><td>{r.attendance_pct ?? '—'}%</td><td>{r.cgpa ?? '—'} / {r.last_sem_sgpa ?? '—'}</td><td>{r.backlogs}</td>
                <td>{eligible ? <span className="pill-ok">Yes{exception ? ' (exception)' : ''}</span> : <span className="pill-bad">No</span>}</td>
                <td className="text-xs text-vs-mute">{why.join('; ')}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        {records.length > 0 && <p className="text-xs text-vs-mute">Last import: {fmtDate(records.map(r => r.imported_at ?? '').sort().at(-1))}</p>}
      </section>
    </div>
  )
}
