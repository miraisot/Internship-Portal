import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase, fetchAll, downloadCsv } from '../../lib/supabase'
import { fmtDate, fmtDateTime } from '../../lib/useStudentData'
import { useAuth } from '../../lib/auth'
import { driveProgress } from '../../lib/pipeline'
import CampusFilter from '../../components/CampusFilter'
import {
  CAMPUSES, GENDER_LABELS, RESIDENCE_LABELS, ROUND_KIND_LABELS, ROUND_RESULT_LABELS,
  type Application, type Campus, type Position, type PositionApplication, type Round, type RoundKind,
  type RoundResult, type RoundResultValue, type StudentDocument, type StudentProfile, type StudentRecord,
} from '../../lib/types'

const STATUSES: PositionApplication['status'][] = ['applied', 'shortlisted', 'offered', 'accepted', 'rejected', 'withdrawn']
const blank = { company: '', role: '', description: '', location: '', stipend: '', stipend_amount: '', apply_by: '', min_cgpa: '', max_backlogs: '', batches: '', pool_only: true }
const campusLabel = (c: Campus[]) => (c.length ? c.join(', ') : 'All colleges')
const num = (s: string) => (s.trim() === '' ? null : Number(s))

/**
 * Company drives with rounds and per-round results. Everyone on staff can see
 * their college's drives; only special and approved admins can change them
 * (enforced by the database, mirrored here). Every change is audit-logged.
 */
export default function AdminDrives() {
  const { staff, canEditPipeline } = useAuth()
  const fixedCampus = staff.super ? null : staff.admin_campus
  const [view, setView] = useState<Campus | ''>('')
  const [positions, setPositions] = useState<Position[]>([])
  const [apps, setApps] = useState<PositionApplication[]>([])
  const [rounds, setRounds] = useState<Round[]>([])
  const [results, setResults] = useState<RoundResult[]>([])
  const [records, setRecords] = useState<StudentRecord[]>([])
  const [cycleApps, setCycleApps] = useState<Application[]>([])
  const [docs, setDocs] = useState<StudentDocument[]>([])
  const [form, setForm] = useState(blank)
  const [campuses, setCampuses] = useState<Campus[]>(fixedCampus ? [fixedCampus] : [])
  const [open, setOpen] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    try {
      const [p, a, r, rr, rec, ca, d] = await Promise.all([
        fetchAll<Position>((x, y) => supabase.from('ip_positions').select('*').order('created_at', { ascending: false }).range(x, y)),
        fetchAll<PositionApplication>((x, y) => supabase.from('ip_position_applications').select('*').order('created_at').range(x, y)),
        fetchAll<Round>((x, y) => supabase.from('ip_rounds').select('*').order('seq').range(x, y)),
        fetchAll<RoundResult>((x, y) => supabase.from('ip_round_results').select('*').range(x, y)),
        fetchAll<StudentRecord>((x, y) => supabase.from('ip_student_records').select('*').range(x, y)),
        fetchAll<Application>((x, y) => supabase.from('ip_applications').select('email, stage, pool_until').range(x, y)),
        fetchAll<StudentDocument>((x, y) => supabase.from('ip_documents').select('email, kind, status, path').eq('kind', 'resume').eq('status', 'approved').range(x, y)),
      ])
      setPositions(p); setApps(a); setRounds(r); setResults(rr); setRecords(rec); setCycleApps(ca); setDocs(d)
    } catch (e) { setErr((e as Error).message) }
  }
  useEffect(() => { load() }, [])

  const recordOf = useMemo(() => new Map(records.map(r => [r.email.toLowerCase(), r])), [records])
  const today = new Date().toISOString().slice(0, 10)
  const inPool = (email: string) => cycleApps.some(a => a.email.toLowerCase() === email && a.stage === 'pool' && (a.pool_until ?? '') >= today)
  const canEdit = (p: Position) => staff.super || (canEditPipeline && p.campuses.length === 1 && p.campuses[0] === staff.admin_campus)

  async function run(q: PromiseLike<{ error: { message: string } | null }>) {
    const { error } = await q
    if (error) setErr(error.message); else { setErr(null); load() }
  }

  async function create(e: FormEvent) {
    e.preventDefault()
    const { stipend_amount, min_cgpa, max_backlogs, batches, apply_by, ...rest } = form
    await run(supabase.from('ip_positions').insert({
      ...rest, apply_by: apply_by || null, stipend_amount: num(stipend_amount), min_cgpa: num(min_cgpa), max_backlogs: num(max_backlogs),
      batches: batches.split(',').map(s => s.trim()).filter(Boolean), campuses: fixedCampus ? [fixedCampus] : campuses,
    }))
    setForm(blank)
  }

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  const shown = positions.filter(p => !view || !p.campuses.length || p.campuses.includes(view))
  return (
    <div className="space-y-6">
      {canEditPipeline ? (
        <form onSubmit={create} className="card grid sm:grid-cols-4 gap-3">
          <h1 className="text-lg font-semibold sm:col-span-4">New company drive</h1>
          <div><label className="label">Company</label><input className="input" value={form.company} onChange={set('company')} required /></div>
          <div><label className="label">Role</label><input className="input" value={form.role} onChange={set('role')} required /></div>
          <div><label className="label">Location</label><input className="input" value={form.location} onChange={set('location')} /></div>
          <div><label className="label">Apply by</label><input className="input" type="date" value={form.apply_by} onChange={set('apply_by')} /></div>
          <div><label className="label">Stipend (shown)</label><input className="input" value={form.stipend} onChange={set('stipend')} placeholder="₹20,000 / month" /></div>
          <div><label className="label">Stipend ₹/month (for analytics)</label><input className="input" type="number" min={0} value={form.stipend_amount} onChange={set('stipend_amount')} /></div>
          <div><label className="label">Min CGPA</label><input className="input" type="number" step="0.01" min={0} max={10} value={form.min_cgpa} onChange={set('min_cgpa')} /></div>
          <div><label className="label">Max backlogs</label><input className="input" type="number" min={0} value={form.max_backlogs} onChange={set('max_backlogs')} /></div>
          <div className="sm:col-span-2"><label className="label">Batches (comma separated, blank = all)</label><input className="input" value={form.batches} onChange={set('batches')} placeholder="2023-27, 2024-28" /></div>
          <div className="sm:col-span-2"><label className="label">Who can apply</label>
            <select className="input" value={form.pool_only ? 'pool' : 'all'} onChange={e => setForm({ ...form, pool_only: e.target.value === 'pool' })}>
              <option value="pool">Talent pool students only</option><option value="all">Any student meeting the criteria</option></select></div>
          <div className="sm:col-span-4"><label className="label">Open to</label>
            {fixedCampus ? <p className="text-sm">{fixedCampus} students</p> : (
              <div className="flex flex-wrap gap-4 text-sm">
                {CAMPUSES.map(c => (
                  <label key={c} className="flex gap-1.5 items-center">
                    <input type="checkbox" checked={campuses.includes(c)} onChange={e => setCampuses(e.target.checked ? [...campuses, c] : campuses.filter(x => x !== c))} />{c}
                  </label>))}
                <span className="text-xs text-vs-mute">{campuses.length ? '' : 'None ticked = all colleges'}</span>
              </div>)}
          </div>
          <div className="sm:col-span-4"><label className="label">Description</label><textarea className="input h-20" value={form.description} onChange={set('description')} /></div>
          <div><button className="btn">Create drive</button></div>
        </form>
      ) : (
        <p className="card text-sm text-vs-mute">You can view the hiring pipeline. Only approved and special admins can change it.</p>
      )}
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <div className="flex items-center gap-2">
        <h2 className="text-lg font-semibold">Drives ({shown.length})</h2>
        {staff.super && <span className="ml-auto"><CampusFilter value={view} onChange={setView} /></span>}
      </div>

      {shown.map(p => {
        const editable = canEdit(p)
        const list = apps.filter(a => a.position_id === p.id)
        const rs = rounds.filter(r => r.position_id === p.id)
        const isOpen = open === p.id
        return (
          <section key={p.id} className="card space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button className="font-semibold text-left" onClick={() => setOpen(isOpen ? null : p.id)}>{isOpen ? '▾' : '▸'} {p.company} · {p.role}</button>
              <span className={p.status === 'open' ? 'pill-ok' : 'pill-mute'}>{p.status === 'open' ? 'Accepting applications' : 'Applications closed'}</span>
              <span className={p.hiring_status === 'active' ? 'pill-info' : 'pill-bad'}>{p.hiring_status === 'active' ? 'Hiring' : 'Hiring closed'}</span>
              <span className="pill-mute">{campusLabel(p.campuses)}</span>
              <span className="text-xs text-vs-mute">{list.length} applicants · {rs.length} rounds{p.apply_by ? ` · apply by ${fmtDate(p.apply_by)}` : ''}</span>
              {editable && (
                <span className="ml-auto flex gap-2">
                  <button className="btn-sm" onClick={() => run(supabase.from('ip_positions').update({ status: p.status === 'open' ? 'closed' : 'open' }).eq('id', p.id))}>{p.status === 'open' ? 'Stop applications' : 'Reopen applications'}</button>
                  <button className="btn-sm" onClick={() => run(supabase.from('ip_positions').update({ hiring_status: p.hiring_status === 'active' ? 'closed' : 'active' }).eq('id', p.id))}>{p.hiring_status === 'active' ? 'Close hiring' : 'Resume hiring'}</button>
                </span>
              )}
            </div>
            {isOpen && <DriveDetail p={p} editable={editable} list={list} rounds={rs} results={results} recordOf={recordOf}
              inPool={inPool} hasResume={e => docs.some(d => d.email.toLowerCase() === e)} run={run} records={records} />}
          </section>
        )
      })}
    </div>
  )
}

function DriveDetail({ p, editable, list, rounds, results, recordOf, records, inPool, hasResume, run }: {
  p: Position; editable: boolean; list: PositionApplication[]; rounds: Round[]; results: RoundResult[]
  recordOf: Map<string, StudentRecord>; records: StudentRecord[]
  inPool: (e: string) => boolean; hasResume: (e: string) => boolean
  run: (q: PromiseLike<{ error: { message: string } | null }>) => Promise<void>
}) {
  const [rf, setRf] = useState<{ name: string; kind: RoundKind; scheduled_at: string }>({ name: '', kind: 'aptitude', scheduled_at: '' })
  const [addEmail, setAddEmail] = useState('')
  const [withPersonal, setWithPersonal] = useState(false)

  // Students who meet this drive's criteria and haven't been added yet
  const eligible = records.filter(r => {
    const e = r.email.toLowerCase()
    if (list.some(a => a.email.toLowerCase() === e)) return false
    if (p.campuses.length && (!r.campus || !p.campuses.includes(r.campus))) return false
    if (p.pool_only) return inPool(e)
    return (p.min_cgpa == null || (r.cgpa ?? 0) >= p.min_cgpa) && (p.max_backlogs == null || r.backlogs <= p.max_backlogs)
      && (!p.batches.length || p.batches.includes(r.batch ?? ''))
  })

  async function addRound(e: FormEvent) {
    e.preventDefault()
    await run(supabase.from('ip_rounds').insert({ position_id: p.id, seq: (rounds.at(-1)?.seq ?? 0) + 1, name: rf.name.trim(), kind: rf.kind, scheduled_at: rf.scheduled_at ? new Date(rf.scheduled_at).toISOString() : null }))
    setRf({ name: '', kind: 'aptitude', scheduled_at: '' })
  }
  const setResult = (round: Round, email: string, result: RoundResultValue) =>
    run(supabase.from('ip_round_results').upsert({ round_id: round.id, email, result, updated_at: new Date().toISOString() }, { onConflict: 'round_id,email' }))
  const addApplicants = (emails: string[]) =>
    run(supabase.from('ip_position_applications').insert(emails.map(email => ({ position_id: p.id, email: email.toLowerCase() }))))

  async function exportCsv() {
    if (withPersonal && !confirm('Include mobile, address and gender in this export? It will be recorded in the audit log.')) return
    let personal = new Map<string, StudentProfile>()
    if (withPersonal) {
      const rows = await fetchAll<StudentProfile>((a, b) => supabase.from('ip_student_profiles').select('*').in('email', list.map(x => x.email.toLowerCase())).range(a, b))
      personal = new Map(rows.map(r => [r.email.toLowerCase(), r]))
    }
    const header = ['name', 'email', 'uid', 'campus', 'batch', 'branch', 'cgpa', 'backlogs', 'status', ...rounds.map((r, i) => `round${i + 1}_${r.kind}`),
      ...(withPersonal ? ['gender', 'residence', 'mobile', 'address'] : [])]
    const rows = list.map(a => {
      const e = a.email.toLowerCase(); const r = recordOf.get(e); const pi = personal.get(e)
      return [r?.name, e, r?.uid, r?.campus, r?.batch, r?.branch, r?.cgpa, r?.backlogs, a.status,
        ...rounds.map(rd => results.find(x => x.round_id === rd.id && x.email.toLowerCase() === e)?.result ?? 'pending'),
        ...(withPersonal ? [pi?.gender ? GENDER_LABELS[pi.gender] : '', pi?.residence ? RESIDENCE_LABELS[pi.residence] : '', pi?.mobile, pi?.address] : [])]
    })
    await supabase.rpc('ip_log_export', { p_entity: 'positions', p_entity_id: p.id, p_summary: `${list.length} applicants of ${p.company}${withPersonal ? ' WITH personal info' : ''}` })
    downloadCsv(`${p.company}-${p.role}-applicants.csv`.replace(/\s+/g, '_'), header, rows)
  }

  return (
    <div className="space-y-4">
      {p.description && <p className="text-sm whitespace-pre-line text-vs-mute">{p.description}</p>}
      <p className="text-xs text-vs-mute">{[p.location, p.stipend, p.pool_only ? 'Talent pool only' : 'Any eligible student',
        p.min_cgpa != null && `CGPA ${p.min_cgpa}+`, p.max_backlogs != null && `≤ ${p.max_backlogs} backlogs`, p.batches.length > 0 && `Batch ${p.batches.join(', ')}`].filter(Boolean).join(' · ')}</p>

      <div>
        <h3 className="text-sm font-semibold mb-2">Rounds</h3>
        <ol className="flex flex-wrap gap-2">
          {rounds.map((r, i) => (
            <li key={r.id} className="rounded border border-vs-border px-2 py-1 text-xs">
              <b>{i + 1}. {r.name || ROUND_KIND_LABELS[r.kind]}</b> <span className="text-vs-mute">{ROUND_KIND_LABELS[r.kind]}{r.scheduled_at ? ` · ${fmtDateTime(r.scheduled_at)}` : ''}</span>
              {editable && <button className="ml-2 text-rose-300" title="Delete round" onClick={() => confirm('Delete this round and its results?') && run(supabase.from('ip_rounds').delete().eq('id', r.id))}>✕</button>}
            </li>
          ))}
          {rounds.length === 0 && <li className="text-xs text-vs-mute">No rounds yet.</li>}
        </ol>
        {editable && (
          <form onSubmit={addRound} className="flex flex-wrap gap-2 items-end mt-2">
            <select className="input max-w-[12rem]" value={rf.kind} onChange={e => setRf({ ...rf, kind: e.target.value as RoundKind })}>
              {Object.entries(ROUND_KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className="input max-w-[14rem]" placeholder="Name (optional)" value={rf.name} onChange={e => setRf({ ...rf, name: e.target.value })} />
            <input className="input max-w-[14rem]" type="datetime-local" value={rf.scheduled_at} onChange={e => setRf({ ...rf, scheduled_at: e.target.value })} />
            <button className="btn-sm">Add round</button>
          </form>
        )}
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-sm font-semibold">Applicants ({list.length})</h3>
          <label className="flex items-center gap-1 text-xs ml-auto"><input type="checkbox" checked={withPersonal} onChange={e => setWithPersonal(e.target.checked)} />Include personal info</label>
          <button className="btn-sm" disabled={!list.length} onClick={exportCsv}>Export CSV</button>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <input className="input max-w-[16rem]" placeholder="Add student by email" value={addEmail} onChange={e => setAddEmail(e.target.value)} />
            <button className="btn-sm" disabled={!addEmail.includes('@')} onClick={() => { addApplicants([addEmail.trim()]); setAddEmail('') }}>Add</button>
            <button className="btn-sm" disabled={!eligible.length} onClick={() => confirm(`Add all ${eligible.length} eligible students to this drive?`) && addApplicants(eligible.map(r => r.email))}>
              Add all eligible ({eligible.length})</button>
          </div>
        )}
        {list.length > 0 && (
          <div className="overflow-auto"><table className="table min-w-[760px]">
            <thead><tr><th>Student</th><th>Where</th>{rounds.map((r, i) => <th key={r.id}>R{i + 1}</th>)}<th>Status</th></tr></thead>
            <tbody>{list.map(a => {
              const e = a.email.toLowerCase(); const r = recordOf.get(e)
              const d = driveProgress(p, a, rounds, results)
              return (
                <tr key={a.id}>
                  <td>{r?.name ?? e}<div className="text-xs text-vs-mute">{e}{r?.cgpa != null ? ` · CGPA ${r.cgpa}` : ''}{inPool(e) ? ' · pool' : ''}{hasResume(e) ? '' : ' · no approved resume'}</div></td>
                  <td className="text-xs">{d.status}</td>
                  {rounds.map(rd => {
                    const v = results.find(x => x.round_id === rd.id && x.email.toLowerCase() === e)?.result ?? 'pending'
                    return <td key={rd.id}>{editable
                      ? <select className="input text-xs" value={v} onChange={ev => setResult(rd, e, ev.target.value as RoundResultValue)}>
                          {Object.entries(ROUND_RESULT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      : <span className="text-xs">{ROUND_RESULT_LABELS[v]}</span>}</td>
                  })}
                  <td>{editable
                    ? <select className="input max-w-[9rem]" value={a.status} onChange={ev => run(supabase.from('ip_position_applications').update({ status: ev.target.value }).eq('id', a.id))}>
                        {STATUSES.map(s => <option key={s}>{s}</option>)}</select>
                    : <span className="capitalize text-xs">{a.status}</span>}</td>
                </tr>
              )
            })}</tbody>
          </table></div>
        )}
        <p className="text-xs text-vs-mute">Exports leave out mobile, address and gender unless "Include personal info" is ticked. Every export is audit-logged. Setting a student to "accepted" removes them from the talent pool.</p>
      </div>
    </div>
  )
}
