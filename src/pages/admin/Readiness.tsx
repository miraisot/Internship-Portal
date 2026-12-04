import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, fmtDateTime } from '../../lib/useStudentData'
import { friendlyDbError } from '../../lib/audit'
import { localIso } from '../../lib/crm'
import CampusFilter from '../../components/CampusFilter'
import type { Campus } from '../../lib/types'
import {
  LINK_LABELS, OVERALL, OVERALL_LABELS, OVERALL_PILL, PASS_SCORE, READINESS_ITEMS, READINESS_STATUSES, STATUS_LABELS, STATUS_PILL,
  emptyReadiness, readinessCsv, readinessSummary, trackerRows,
  type ItemKey, type LinkKey, type Overall, type Readiness, type ReadinessStatus, type RosterStudent, type TrackerRow,
} from '../../lib/readiness'

const MINE = '__mine__', NONE = '__none__'

export default function AdminReadiness() {
  const { profile, staff } = useAuth()
  const me = profile?.email.toLowerCase() ?? ''
  const [roster, setRoster] = useState<RosterStudent[]>([])
  const [rows, setRows] = useState<Readiness[]>([])
  const [loaded, setLoaded] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [campus, setCampus] = useState<Campus | ''>('')
  const [mentor, setMentor] = useState('')
  const [overall, setOverall] = useState<Overall | ''>('')
  const [firstYears, setFirstYears] = useState(false)
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [bulkMentor, setBulkMentor] = useState('')
  const [editing, setEditing] = useState<string | null>(null)
  const today = new Date()

  async function load() {
    const [ro, re] = await Promise.all([
      supabase.rpc('ip_readiness_roster'),
      supabase.from('ip_readiness').select('*'),
    ])
    const e = ro.error || re.error
    setErr(e ? friendlyDbError(e.message) : null)
    setRoster((ro.data as RosterStudent[]) ?? []); setRows((re.data as Readiness[]) ?? []); setLoaded(true)
  }
  useEffect(() => { load() }, [])

  const all = useMemo(() => trackerRows(roster, rows, today), [roster, rows])
  const scoped = all.filter(t => (!campus || t.student.campus === campus) && (firstYears || t.overall !== 'not_eligible'))
  const summary = readinessSummary(scoped)
  const mentors = useMemo(() => [...new Set(rows.map(r => r.mentor_email).filter(Boolean))].sort(), [rows])
  const shown = scoped.filter(t =>
    (!overall || t.overall === overall) &&
    (!mentor || (mentor === MINE ? t.r?.mentor_email === me : mentor === NONE ? !t.r?.mentor_email : t.r?.mentor_email === mentor)) &&
    (!q || `${t.student.name ?? ''} ${t.student.email}`.toLowerCase().includes(q.toLowerCase())))

  /** Save only the changed fields; creates the row on first save. */
  async function save(email: string, patch: Partial<Readiness>) {
    setErr(null)
    const { data, error } = await supabase.from('ip_readiness')
      .upsert({ email: email.toLowerCase(), ...patch }, { onConflict: 'email' }).select('*').single()
    if (error) { setErr(friendlyDbError(error.message)); return false }
    setRows(rs => [...rs.filter(r => r.email !== data.email), data as Readiness])
    return true
  }

  async function assignMentor() {
    const m = bulkMentor.trim().toLowerCase()
    if (m && !m.includes('@')) return setErr('Enter the mentor\'s email address.')
    setErr(null)
    const { error } = await supabase.from('ip_readiness')
      .upsert([...picked].map(email => ({ email, mentor_email: m })), { onConflict: 'email' })
    if (error) return setErr(friendlyDbError(error.message))
    setPicked(new Set()); setBulkMentor(''); load()
  }

  function download() {
    const url = URL.createObjectURL(new Blob([readinessCsv(shown)], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `readiness-${localIso(today)}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  const togglePick = (email: string) => setPicked(p => { const n = new Set(p); n.has(email) ? n.delete(email) : n.add(email); return n })
  const allPicked = shown.length > 0 && shown.every(t => picked.has(t.student.email))
  const editRow = editing ? all.find(t => t.student.email === editing) : undefined
  const pct = (n: number) => (summary.eligible ? Math.round((n / summary.eligible) * 100) : 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-lg font-semibold">Readiness tracker</h1>
          <p className="text-sm text-vs-mute">Every student's progress through the 3-week sprint. Ready = all six items passed.</p>
        </div>
        <button className="btn-sm ml-auto" onClick={download} disabled={!shown.length}>Download CSV</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <section className="card space-y-3">
        <div className="flex flex-wrap gap-1.5">
          <button className={overall === '' ? 'btn-sm' : 'btn-ghost'} onClick={() => setOverall('')}>All {summary.total}</button>
          {OVERALL.filter(o => firstYears || o !== 'not_eligible').map(o => (
            <button key={o} className={overall === o ? 'btn-sm' : 'btn-ghost'} onClick={() => setOverall(o)}>
              <span className={OVERALL_PILL[o]}>{OVERALL_LABELS[o]}</span> <span className="tabular-nums">{summary.overall[o]}</span>
            </button>))}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {READINESS_ITEMS.map(i => (
            <div key={i.key} className="rounded-lg bg-vs-panel px-3 py-2">
              <div className="text-xs text-vs-mute">{i.label} passed</div>
              <div className="text-lg font-semibold tabular-nums">{summary.passed[i.key]}<span className="text-sm text-vs-mute"> / {summary.eligible}</span></div>
              <div className="h-1.5 rounded bg-vs-border mt-1"><div className="h-1.5 rounded bg-emerald-500" style={{ width: `${pct(summary.passed[i.key])}%` }} /></div>
            </div>))}
        </div>
      </section>

      <div className="flex flex-wrap gap-3 items-center">
        {(staff.super || staff.coordinator) && <CampusFilter value={campus} onChange={setCampus} />}
        <select className="input max-w-[14rem]" value={mentor} onChange={e => setMentor(e.target.value)}>
          <option value="">All mentors</option>
          <option value={MINE}>My students</option>
          <option value={NONE}>No mentor yet</option>
          {mentors.map(m => <option key={m} value={m}>{m}</option>)}
        </select>
        <input className="input max-w-xs" placeholder="Search name or email" value={q} onChange={e => setQ(e.target.value)} />
        <label className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={firstYears} onChange={e => setFirstYears(e.target.checked)} />Show first-years</label>
      </div>

      {picked.size > 0 && (
        <div className="card flex flex-wrap items-center gap-2">
          <span className="text-sm">{picked.size} selected</span>
          <input className="input max-w-xs" list="ip-mentors" placeholder="Mentor email (blank = remove)" value={bulkMentor} onChange={e => setBulkMentor(e.target.value)} />
          <datalist id="ip-mentors">{mentors.map(m => <option key={m} value={m} />)}</datalist>
          <button className="btn-sm" onClick={assignMentor}>Assign mentor</button>
          <button className="btn-ghost" onClick={() => setPicked(new Set())}>Clear</button>
        </div>)}

      {editRow && <EditPanel row={editRow} mentors={mentors} onClose={() => setEditing(null)}
        onSave={async patch => { if (await save(editRow.student.email, patch)) setEditing(null) }} />}

      <div className="card overflow-x-auto">
        {loaded && !roster.length ? (
          <p className="text-sm text-vs-mute">No students yet. Import the student list on the Students page; everyone imported shows here.</p>
        ) : !shown.length ? <p className="text-sm text-vs-mute">{loaded ? 'No students match these filters.' : 'Loading…'}</p> : (
          <table className="table">
            <thead><tr>
              <th><input type="checkbox" checked={allPicked} aria-label="Select all shown"
                onChange={() => setPicked(allPicked ? new Set() : new Set(shown.map(t => t.student.email)))} /></th>
              <th>Student</th><th>Mentor</th>
              {READINESS_ITEMS.map(i => <th key={i.key}>{i.short}</th>)}
              <th title={`Gate scores out of 20; ${PASS_SCORE} passes`}>Resume / Product</th>
              <th>Overall</th><th>Next step</th><th></th>
            </tr></thead>
            <tbody>{shown.slice(0, 500).map(t => (
              <Row key={t.student.email} t={t} picked={picked.has(t.student.email)} onPick={() => togglePick(t.student.email)}
                onStatus={(k, v) => save(t.student.email, { [k]: v } as Partial<Readiness>)} onEdit={() => setEditing(t.student.email)} today={today} />))}
            </tbody>
          </table>)}
        {shown.length > 500 && <p className="text-xs text-vs-mute pt-2">Showing the first 500 of {shown.length}. Narrow the filters or download the CSV.</p>}
      </div>
    </div>
  )
}

function Row({ t, picked, onPick, onStatus, onEdit, today }: {
  t: TrackerRow; picked: boolean; onPick: () => void; onStatus: (k: ItemKey, v: ReadinessStatus) => void; onEdit: () => void; today: Date
}) {
  const { student: s, r } = t
  const score = (n: number | null | undefined) => n == null ? '—'
    : <span className={n < PASS_SCORE ? 'text-amber-300' : ''}>{n}</span>
  const overdue = !!r?.next_due && r.next_due < localIso(today)
  return (
    <tr>
      <td><input type="checkbox" checked={picked} onChange={onPick} aria-label={`Select ${s.name ?? s.email}`} /></td>
      <td><div>{s.name ?? s.email}</div><div className="text-xs text-vs-mute">{[s.campus, s.year ? `Year ${s.year}` : null].filter(Boolean).join(' · ')}</div></td>
      <td className="text-xs text-vs-mute">{r?.mentor_email || '—'}</td>
      {READINESS_ITEMS.map(i => {
        const v = r?.[i.key] ?? 'not_started'
        const href = i.link ? r?.[i.link as LinkKey] : ''
        return (
          <td key={i.key}>
            <select className={`${STATUS_PILL[v]} cursor-pointer border-0`} value={v} aria-label={`${i.label} for ${s.name ?? s.email}`}
              onChange={e => onStatus(i.key, e.target.value as ReadinessStatus)}>
              {READINESS_STATUSES.map(o => <option key={o} value={o}>{STATUS_LABELS[o]}</option>)}
            </select>
            {href && <a className="block text-xs text-vs-accent mt-0.5" href={href} target="_blank" rel="noreferrer">link</a>}
          </td>)
      })}
      <td className="tabular-nums">{score(r?.resume_score)} / {score(r?.product_score)}</td>
      <td><span className={OVERALL_PILL[t.overall]}>{OVERALL_LABELS[t.overall]}</span></td>
      <td className="text-xs max-w-[14rem]">{r?.next_step || <span className="text-vs-mute">—</span>}
        {r?.next_due && <div className={overdue ? 'text-rose-300' : 'text-vs-mute'}>{overdue ? 'Overdue · ' : 'Due '}{fmtDate(r.next_due)}</div>}</td>
      <td><button className="btn-sm" onClick={onEdit}>Edit</button></td>
    </tr>
  )
}

function EditPanel({ row, mentors, onSave, onClose }: {
  row: TrackerRow; mentors: string[]; onSave: (patch: Partial<Readiness>) => void; onClose: () => void
}) {
  const [f, setF] = useState<Readiness>(row.r ?? emptyReadiness(row.student.email))
  useEffect(() => { setF(row.r ?? emptyReadiness(row.student.email)) }, [row.student.email])
  const set = <K extends keyof Readiness>(k: K, v: Readiness[K]) => setF({ ...f, [k]: v })
  const num = (v: string) => (v === '' ? null : Math.max(0, Math.min(20, Math.round(Number(v)))))

  function submit(e: FormEvent) {
    e.preventDefault()
    const { updated_at, updated_by, ...rest } = f
    onSave({ ...rest, mentor_email: f.mentor_email.trim().toLowerCase(), next_due: f.next_due || null })
  }

  return (
    <form onSubmit={submit} className="card space-y-4 border-vs-accent/50">
      <div className="flex flex-wrap items-baseline gap-2">
        <h2 className="font-semibold">{row.student.name ?? row.student.email}</h2>
        <span className="text-xs text-vs-mute">{row.student.email}</span>
        {row.r?.updated_at && <span className="text-xs text-vs-mute ml-auto">Last changed {fmtDateTime(row.r.updated_at)}{row.r.updated_by ? ` by ${row.r.updated_by}` : ''}</span>}
      </div>
      <div className="grid sm:grid-cols-3 gap-3">
        <div><label className="label">Mentor email</label>
          <input className="input" list="ip-mentors-edit" value={f.mentor_email} onChange={e => set('mentor_email', e.target.value)} />
          <datalist id="ip-mentors-edit">{mentors.map(m => <option key={m} value={m} />)}</datalist></div>
        <div><label className="label">Resume score / 20</label>
          <input className="input" type="number" min={0} max={20} value={f.resume_score ?? ''} onChange={e => set('resume_score', num(e.target.value))} /></div>
        <div><label className="label">Product score / 20</label>
          <input className="input" type="number" min={0} max={20} value={f.product_score ?? ''} onChange={e => set('product_score', num(e.target.value))} /></div>
      </div>
      <div className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {READINESS_ITEMS.map(i => (
          <div key={i.key}><label className="label">{i.short}</label>
            <select className="input" value={f[i.key]} onChange={e => set(i.key, e.target.value as ReadinessStatus)}>
              {READINESS_STATUSES.map(o => <option key={o} value={o}>{STATUS_LABELS[o]}</option>)}
            </select></div>))}
      </div>
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {(Object.keys(LINK_LABELS) as LinkKey[]).map(k => (
          <div key={k}><label className="label">{LINK_LABELS[k]}</label>
            <input className="input" type="url" placeholder="https://" value={f[k]} onChange={e => set(k, e.target.value)} /></div>))}
      </div>
      <div className="grid sm:grid-cols-[1fr_12rem] gap-3">
        <div><label className="label">Next step</label><input className="input" value={f.next_step} onChange={e => set('next_step', e.target.value)} /></div>
        <div><label className="label">Due</label><input className="input" type="date" value={f.next_due ?? ''} onChange={e => set('next_due', e.target.value || null)} /></div>
      </div>
      <div><label className="label">Notes</label><textarea className="input min-h-[4rem]" value={f.notes} onChange={e => set('notes', e.target.value)} /></div>
      <div className="flex gap-2"><button className="btn">Save</button><button type="button" className="btn-ghost" onClick={onClose}>Cancel</button></div>
    </form>
  )
}
