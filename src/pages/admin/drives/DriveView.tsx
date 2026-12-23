import { FormEvent, ReactNode, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase, fetchAll, downloadCsv, openFile } from '../../../lib/supabase'
import { fmtDate, fmtDateTime } from '../../../lib/useStudentData'
import { usePlacementData, todayIso, type PlacementData } from '../../../lib/placementData'
import { DRIVE_RULE, driveBlocker } from '../../../lib/eligibility'
import { driveProgress } from '../../../lib/pipeline'
import {
  COMPANY_RATING_LABELS, DRIVE_MODE_LABELS, GENDER_LABELS, RESIDENCE_LABELS, ROUND_KIND_LABELS, ROUND_RESULT_LABELS,
  type ReviewStatus, type Position, type PositionApplication, type Round, type RoundKind, type RoundResult, type RoundResultValue,
  type StudentProfile, type StudentRecord,
} from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { PageHeader, SchemaNotice } from '../../../components/ui'
import { StagePill, campusLabel, useCanEditDrive } from './shared'

const STATUSES: PositionApplication['status'][] = ['applied', 'shortlisted', 'offered', 'accepted', 'rejected', 'withdrawn']
type Run = (q: PromiseLike<{ error: { message: string } | null }>) => Promise<void>

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-vs-mute">{label}</dt>
      <dd className="text-sm font-medium mt-0.5">{children || <span className="text-vs-mute font-normal">—</span>}</dd>
    </div>
  )
}

/** One drive: details, internal notes, rounds and applicants. Changes are limited to special / approved admins. */
export default function DriveView() {
  const { id } = useParams()
  const { d, error, newSchemaMissing, reload } = usePlacementData()
  const canEdit = useCanEditDrive()
  const nav = useNavigate()
  const [err, setErr] = useState<string | null>(null)

  const run: Run = async q => {
    const { error } = await q
    if (error) setErr(error.message); else { setErr(null); await reload() }
  }

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>
  const p = d.positions.find(x => x.id === id)
  if (!p) return <p className="text-vs-mute">Drive not found, or not open to your college. <Link to="/admin/drives" className="text-vs-accent">Back to drives</Link></p>

  const editable = canEdit(p)
  async function remove(p: Position) {
    const n = d!.apps.filter(a => a.position_id === p.id).length
    const what = n ? `

This also deletes its ${n} applicant${n === 1 ? '' : 's'}, all round results and the drive notes.` : ''
    if (!confirm(`Delete the ${p.company} · ${p.role} drive?${what}

This cannot be undone.`)) return
    const { error } = await supabase.from('ip_positions').delete().eq('id', p.id).select('id')
      .then(r => (r.error || r.data?.length ? r : { error: { message: 'Not deleted: you can only delete drives open just to your colleges.' } }))
    if (error) return setErr(error.message)
    await reload(); nav('/admin/drives')
  }
  const notes = d.notes.find(x => x.position_id === p.id)
  const lead = p.hr_lead_id ? d.leads.find(l => l.id === p.hr_lead_id) : undefined
  const criteria = [!p.pool_only && DRIVE_RULE, p.max_backlogs != null && `≤ ${p.max_backlogs} backlogs`, p.batches.length > 0 && `Batch ${p.batches.join(', ')}`].filter(Boolean).join(' · ')

  return (
    <div className="space-y-5">
      {newSchemaMissing && <SchemaNotice />}
      <PageHeader title={p.company} sub={p.role} back="/admin/drives">
        <StagePill stage={p.drive_stage} />
        <span className={p.status === 'open' ? 'pill-ok' : 'pill-mute'}>{p.status === 'open' ? 'Accepting applications' : 'Applications closed'}</span>
        <span className={p.hiring_status === 'active' ? 'pill-info' : 'pill-bad'}>{p.hiring_status === 'active' ? 'Hiring' : 'Hiring closed'}</span>
        {editable && <>
          <button className="btn-ghost" onClick={() => run(supabase.from('ip_positions').update({ status: p.status === 'open' ? 'closed' : 'open' }).eq('id', p.id))}>
            {p.status === 'open' ? 'Stop applications' : 'Reopen applications'}</button>
          <button className="btn-ghost" onClick={() => run(supabase.from('ip_positions').update({ hiring_status: p.hiring_status === 'active' ? 'closed' : 'active' }).eq('id', p.id))}>
            {p.hiring_status === 'active' ? 'Close hiring' : 'Resume hiring'}</button>
          <Link to={`/admin/drives/${p.id}/edit`} className="btn inline-flex items-center gap-1.5"><Icon name="edit" />Edit</Link>
          <button className="btn-ghost text-rose-500" onClick={() => remove(p)}>Delete</button>
        </>}
      </PageHeader>
      {!editable && <p className="text-sm text-vs-mute -mt-2">View only: special admins, and approved admins of every college this drive is open to, can change it.</p>}
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <div className="grid lg:grid-cols-3 gap-5">
        <section className="card lg:col-span-2">
          <h2 className="font-semibold mb-4">Drive details</h2>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
            <Fact label="Interview date">{p.interview_date && fmtDate(p.interview_date)}</Fact>
            <Fact label="Technology">{p.technology}</Fact>
            <Fact label="Openings">{p.openings != null && String(p.openings)}</Fact>
            <Fact label="Salary">{p.stipend}</Fact>
            <Fact label="Experience">{p.experience}</Fact>
            <Fact label="Qualification">{p.qualification}</Fact>
            <Fact label="Mode">{p.mode && DRIVE_MODE_LABELS[p.mode]}</Fact>
            <Fact label="Location">{p.location}</Fact>
            <Fact label="Coordinator">{p.coordinator}</Fact>
            <Fact label="Apply by">{p.apply_by && fmtDate(p.apply_by)}</Fact>
            <Fact label="Who can apply">{p.pool_only ? 'Talent pool only' : 'Any eligible student'}</Fact>
            <Fact label="Criteria">{criteria}</Fact>
            <Fact label="Open to">{campusLabel(p.campuses)}</Fact>
            <Fact label="HR lead">{lead && <Link to={`/admin/hr-leads/${lead.id}`} className="text-vs-accent">{lead.hr_name || lead.company}</Link>}</Fact>
          </dl>
          {p.description && <div className="border-t border-vs-border mt-5 pt-4">
            <h3 className="text-xs text-vs-mute mb-1">Description (students see this)</h3>
            <p className="text-sm whitespace-pre-line">{p.description}</p></div>}
        </section>

        <section className="card">
          <h2 className="font-semibold">Internal notes</h2>
          <p className="text-xs text-vs-mute mb-4">Admins only</p>
          <dl className="space-y-4">
            <Fact label="Status">{notes?.company_rating && COMPANY_RATING_LABELS[notes.company_rating]}</Fact>
            <Fact label="Video testimonial">{notes ? (notes.video_testimonial ? 'Yes' : 'No') : ''}</Fact>
            <Fact label="Feedback">{notes?.feedback && <span className="whitespace-pre-line font-normal">{notes.feedback}</span>}</Fact>
            <Fact label="Note">{notes?.note && <span className="whitespace-pre-line font-normal">{notes.note}</span>}</Fact>
          </dl>
        </section>
      </div>

      <Pipeline p={p} editable={editable} run={run}
        list={d.apps.filter(a => a.position_id === p.id)} rounds={d.rounds.filter(r => r.position_id === p.id)} results={d.results}
        records={d.records} cycleApps={d.cycleApps} resumes={d.resumes} />
    </div>
  )
}

const RESUME_NOTE: Record<ReviewStatus, string> = { approved: '', pending: ' (approval pending)', rejected: ' (rejected)' }

function Pipeline({ p, editable, list, rounds, results, records, cycleApps, resumes, run }: {
  p: Position; editable: boolean; list: PositionApplication[]; rounds: Round[]; results: RoundResult[]
  records: StudentRecord[]; cycleApps: Array<{ email: string; stage: string; pool_until: string | null }>; resumes: PlacementData['resumes']; run: Run
}) {
  const [rf, setRf] = useState<{ name: string; kind: RoundKind; scheduled_at: string }>({ name: '', kind: 'aptitude', scheduled_at: '' })
  const [addEmail, setAddEmail] = useState('')
  const [withPersonal, setWithPersonal] = useState(false)
  const recordOf = useMemo(() => new Map(records.map(r => [r.email.toLowerCase(), r])), [records])
  const today = todayIso()
  const inPool = (email: string) => cycleApps.some(a => a.email.toLowerCase() === email && a.stage === 'pool' && (a.pool_until ?? '') >= today)
  // The newest approved resume, or the newest one if none is approved yet
  const resumeOf = (email: string) => {
    const own = resumes.filter(d => d.email.toLowerCase() === email)
    return own.find(d => d.status === 'approved') ?? own[0]
  }

  // Students who meet this drive's criteria and haven't been added yet
  const eligible = records.filter(r => {
    const e = r.email.toLowerCase()
    if (list.some(a => a.email.toLowerCase() === e)) return false
    if (p.campuses.length && (!r.campus || !p.campuses.includes(r.campus))) return false
    if (p.pool_only) return inPool(e)
    return !driveBlocker(p, r)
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
    <>
      <section className="card">
        <h2 className="font-semibold mb-3">Rounds</h2>
        <ol className="flex flex-wrap gap-2">
          {rounds.map((r, i) => (
            <li key={r.id} className="rounded-lg border border-vs-border bg-vs-panel/40 px-3 py-2 text-xs">
              <b>{i + 1}. {r.name || ROUND_KIND_LABELS[r.kind]}</b> <span className="text-vs-mute">{ROUND_KIND_LABELS[r.kind]}{r.scheduled_at ? ` · ${fmtDateTime(r.scheduled_at)}` : ''}</span>
              {editable && <button className="ml-2 text-rose-600" title="Delete round" aria-label="Delete round"
                onClick={() => confirm('Delete this round and all its results? This cannot be undone.') && run(supabase.from('ip_rounds').delete().eq('id', r.id))}>✕</button>}
            </li>
          ))}
          {rounds.length === 0 && <li className="text-sm text-vs-mute">No rounds yet.</li>}
        </ol>
        {editable && (
          <form onSubmit={addRound} className="flex flex-wrap gap-2 items-end mt-4">
            <select className="input !w-48" value={rf.kind} onChange={e => setRf({ ...rf, kind: e.target.value as RoundKind })} aria-label="Round type">
              {Object.entries(ROUND_KIND_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            <input className="input !w-56" placeholder="Name (optional)" value={rf.name} onChange={e => setRf({ ...rf, name: e.target.value })} />
            <input className="input !w-56" type="datetime-local" value={rf.scheduled_at} onChange={e => setRf({ ...rf, scheduled_at: e.target.value })} aria-label="Scheduled at" />
            <button className="btn-ghost">Add round</button>
          </form>
        )}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="font-semibold">Applicants ({list.length})</h2>
          {list.length > 0 && <Link to={`/admin/applicants?drive=${p.id}`} className="text-sm text-vs-accent hover:underline">Status counts and filters →</Link>}
          <label className="flex items-center gap-1.5 text-sm ml-auto"><input type="checkbox" checked={withPersonal} onChange={e => setWithPersonal(e.target.checked)} />Include personal info</label>
          <button className="btn-ghost" disabled={!list.length} onClick={exportCsv}>Export CSV</button>
        </div>
        {editable && (
          <div className="flex flex-wrap gap-2 items-center text-sm">
            <input className="input !w-64" placeholder="Add student by email" value={addEmail} onChange={e => setAddEmail(e.target.value)} />
            <button className="btn-ghost" disabled={!addEmail.includes('@')} onClick={() => { addApplicants([addEmail.trim()]); setAddEmail('') }}>Add</button>
            <button className="btn-ghost" disabled={!eligible.length} onClick={() => confirm(`Add all ${eligible.length} eligible students to this drive?`) && addApplicants(eligible.map(r => r.email))}>
              Add all eligible ({eligible.length})</button>
          </div>
        )}
        {list.length > 0 && (
          <div className="overflow-auto"><table className="table min-w-[760px]">
            <thead><tr><th>Student</th><th>Where</th>{rounds.map((r, i) => <th key={r.id}>R{i + 1}</th>)}<th>Status</th></tr></thead>
            <tbody>{list.map(a => {
              const e = a.email.toLowerCase(); const r = recordOf.get(e)
              const dp = driveProgress(p, a, rounds, results)
              return (
                <tr key={a.id}>
                  <td>{r?.name ?? e}<div className="text-xs text-vs-mute">{e}{r?.cgpa != null ? ` · CGPA ${r.cgpa}` : ''}{inPool(e) ? ' · pool' : ''}{' · '}{resumeOf(e) ? <button className="text-vs-accent hover:underline" onClick={() => openFile(resumeOf(e)!.path)}>Resume{RESUME_NOTE[resumeOf(e)!.status]}</button> : 'no resume'}</div></td>
                  <td className="text-xs">{dp.status}</td>
                  {rounds.map(rd => {
                    const v = results.find(x => x.round_id === rd.id && x.email.toLowerCase() === e)?.result ?? 'pending'
                    return <td key={rd.id}>{editable
                      ? <select className="input !py-1 text-xs" value={v} onChange={ev => setResult(rd, e, ev.target.value as RoundResultValue)} aria-label={`Round ${rd.seq} result`}>
                          {Object.entries(ROUND_RESULT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
                      : <span className="text-xs">{ROUND_RESULT_LABELS[v]}</span>}</td>
                  })}
                  <td>{editable
                    ? <select className="input !py-1 !w-36" value={a.status} onChange={ev => run(supabase.from('ip_position_applications').update({ status: ev.target.value }).eq('id', a.id))} aria-label="Status">
                        {STATUSES.map(s => <option key={s}>{s}</option>)}</select>
                    : <span className="capitalize text-xs">{a.status}</span>}</td>
                </tr>
              )
            })}</tbody>
          </table></div>
        )}
        <p className="text-xs text-vs-mute">Exports leave out mobile, address and gender unless "Include personal info" is ticked. Every export is audit-logged. Setting a student to "accepted" removes them from the talent pool.</p>
      </section>
    </>
  )
}
