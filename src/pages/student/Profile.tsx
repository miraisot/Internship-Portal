import { FormEvent, useEffect, useState } from 'react'
import { supabase, openFile } from '../../lib/supabase'
import { useStudentData, fmtDate } from '../../lib/useStudentData'
import { mean } from '../../lib/pipeline'
import {
  GENDER_LABELS, RESIDENCE_LABELS, TERMS, isSchoolTerm, termLabel,
  type Marks, type ReviewStatus, type StudentDocument, type StudentProfile, type Term,
} from '../../lib/types'

type Tab = 'documents' | 'profile' | 'marks'
const TABS: Array<[Tab, string]> = [['documents', 'Resume & certificates'], ['profile', 'Placement profile'], ['marks', 'Marks']]

export function StatusPill({ status, note }: { status: ReviewStatus; note?: string }) {
  const cls = status === 'approved' ? 'pill-ok' : status === 'rejected' ? 'pill-bad' : 'pill-warn'
  return <span className={cls} title={note || undefined}>{status === 'pending' ? 'Pending approval' : status}{note ? ' ⓘ' : ''}</span>
}

export default function Profile() {
  const [tab, setTab] = useState<Tab>('documents')
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1 border-b border-vs-border">
        {TABS.map(([k, label]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`px-3 py-2 text-sm -mb-px border-b-2 ${tab === k ? 'border-vs-accent text-vs-text font-medium' : 'border-transparent text-vs-mute hover:text-vs-text'}`}>{label}</button>
        ))}
      </div>
      {tab === 'documents' && <Documents />}
      {tab === 'profile' && <PlacementProfile />}
      {tab === 'marks' && <MarksTab />}
    </div>
  )
}

// ---------- Resume & certificates ----------------------------------------------
async function uploadPdf(userId: string, folder: string, file: File): Promise<string> {
  if (file.type !== 'application/pdf') throw new Error('Upload a PDF.')
  if (file.size > 5 * 1024 * 1024) throw new Error('The file must be under 5 MB.')
  const path = `${userId}/${folder}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
  const { error } = await supabase.storage.from('ip-resumes').upload(path, file, { contentType: 'application/pdf' })
  if (error) throw new Error(error.message)
  return path
}

function Documents() {
  const { profile, documents, reload } = useStudentData()
  const [kind, setKind] = useState<StudentDocument['kind']>('resume')
  const [title, setTitle] = useState('')
  const [issued, setIssued] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null)
    if (!file) return setErr('Choose a PDF.')
    setBusy(true)
    try {
      const path = await uploadPdf(profile!.id, 'docs', file)
      const { error } = await supabase.from('ip_documents').insert({
        email: profile!.email.toLowerCase(), kind, title: title.trim() || (kind === 'resume' ? 'Resume' : file.name),
        path, issued_on: issued || null,
      })
      if (error) throw new Error(error.message)
      setTitle(''); setIssued(''); setFile(null); (e.target as HTMLFormElement).reset()
      await reload()
    } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }

  async function remove(d: StudentDocument) {
    if (!confirm(`Delete "${d.title}"?`)) return
    const { error } = await supabase.from('ip_documents').delete().eq('id', d.id)
    if (error) return setErr(error.message)
    await supabase.storage.from('ip-resumes').remove([d.path])
    reload()
  }

  return (
    <div className="space-y-4">
      <form onSubmit={submit} className="card grid sm:grid-cols-4 gap-3 items-end">
        <p className="sm:col-span-4 text-sm text-vs-mute">Upload your resume and recognised certificates as PDFs. Your resume needs no approval: it is ready as soon as you upload it, and the newest one is used. An admin approves certificates.</p>
        <div><label className="label">Type</label>
          <select className="input" value={kind} onChange={e => setKind(e.target.value as StudentDocument['kind'])}>
            <option value="resume">Resume</option><option value="certificate">Certificate</option></select></div>
        <div><label className="label">Title</label><input className="input" value={title} onChange={e => setTitle(e.target.value)} placeholder={kind === 'resume' ? 'Resume' : 'e.g. AWS Cloud Practitioner'} /></div>
        <div><label className="label">Issued on</label><input className="input" type="date" value={issued} onChange={e => setIssued(e.target.value)} /></div>
        <div><label className="label">PDF (max 5 MB)</label><input type="file" accept="application/pdf" className="text-sm w-full" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
        {err && <p className="sm:col-span-4 text-sm text-rose-300">{err}</p>}
        <div><button className="btn" disabled={busy}>{busy ? 'Uploading…' : kind === 'resume' ? 'Upload resume' : 'Upload for approval'}</button></div>
      </form>

      <section className="card">
        {documents.length === 0 ? <p className="text-sm text-vs-mute">Nothing uploaded yet.</p> : (
          <div className="overflow-auto"><table className="table min-w-[560px]">
            <thead><tr><th>Document</th><th>Type</th><th>Uploaded</th><th>Status</th><th></th></tr></thead>
            <tbody>{documents.map(d => (
              <tr key={d.id}>
                <td><button className="text-vs-accent" onClick={() => openFile(d.path)}>{d.title}</button>
                  {d.issued_on && <div className="text-xs text-vs-mute">Issued {fmtDate(d.issued_on)}</div>}</td>
                <td className="capitalize">{d.kind}</td>
                <td>{fmtDate(d.created_at)}</td>
                <td>{d.kind === 'resume' ? <span className="pill-ok">Uploaded</span> : <StatusPill status={d.status} note={d.review_note} />}
                  {d.kind !== 'resume' && d.status === 'rejected' && d.review_note && <div className="text-xs text-rose-200 mt-1">{d.review_note}</div>}</td>
                <td className="text-right">{d.status !== 'approved' && <button className="btn-sm" onClick={() => remove(d)}>Delete</button>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  )
}

// ---------- Placement profile ----------------------------------------------------
const emptyPersonal = (email: string): StudentProfile => ({
  email, gender: null, dob: null, residence: null, mobile: '', address: '', parent_name: '', parent_mobile: '',
  linkedin: '', github: '', locked: false, verified_at: null,
})

function PlacementProfile() {
  const { profile, record, personal, reload } = useStudentData()
  const [f, setF] = useState<StudentProfile>(personal ?? emptyPersonal(profile!.email.toLowerCase()))
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (personal) setF(personal) }, [personal])
  const locked = !!personal?.locked

  async function save(e: FormEvent) {
    e.preventDefault(); setMsg(null)
    if (f.mobile && !/^[+\d][\d\s-]{7,}$/.test(f.mobile)) return setMsg('Enter a valid mobile number.')
    setBusy(true)
    const { locked: _l, verified_at: _v, updated_at: _u, ...row } = f
    const { error } = await supabase.from('ip_student_profiles')
      .upsert({ ...row, email: profile!.email.toLowerCase(), updated_at: new Date().toISOString() }, { onConflict: 'email' })
    setBusy(false)
    if (error) return setMsg(error.message)
    setMsg('Saved.'); reload()
  }
  const set = <K extends keyof StudentProfile>(k: K) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: (e.target.value || (['gender', 'dob', 'residence'].includes(k) ? null : '')) as StudentProfile[K] })

  const summary: Array<[string, string | number | null | undefined]> = [
    ['Name', record?.name], ['Email', profile?.email], ['UID', record?.uid], ['Campus', record?.campus],
    ['Branch', record?.branch], ['Batch', record?.batch], ['Year', record?.year], ['Semester', record?.semester],
    ['Attendance', record?.attendance_pct != null ? `${record.attendance_pct}%` : null], ['CGPA', record?.cgpa],
    ['Backlogs', record?.backlogs],
  ]
  return (
    <div className="space-y-4">
      <section className="card">
        <h2 className="font-semibold mb-3">Profile summary</h2>
        <dl className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-2 text-sm">
          {summary.map(([k, v]) => <div key={k}><dt className="label">{k}</dt><dd>{v ?? '—'}</dd></div>)}
        </dl>
        <p className="text-xs text-vs-mute mt-3">These come from the college records. If something is wrong, contact your placement cell.</p>
      </section>

      <form onSubmit={save} className="card grid sm:grid-cols-3 gap-3">
        <div className="sm:col-span-3 flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Personal info</h2>
          {locked ? <span className="pill-ok">Verified{personal?.verified_at ? ` ${fmtDate(personal.verified_at)}` : ''} · locked</span> : <span className="pill-mute">Editable</span>}
          <span className="text-xs text-vs-mute ml-auto">Visible only to you and your college's placement admins.</span>
        </div>
        <fieldset disabled={locked} className="contents">
          <div><label className="label">Gender</label>
            <select className="input" value={f.gender ?? ''} onChange={set('gender')}>
              <option value="">—</option>{Object.entries(GENDER_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Date of birth</label><input className="input" type="date" value={f.dob ?? ''} onChange={set('dob')} /></div>
          <div><label className="label">Day scholar / hostel</label>
            <select className="input" value={f.residence ?? ''} onChange={set('residence')}>
              <option value="">—</option>{Object.entries(RESIDENCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Mobile number</label><input className="input" inputMode="tel" value={f.mobile} onChange={set('mobile')} /></div>
          <div><label className="label">Parent / guardian name</label><input className="input" value={f.parent_name} onChange={set('parent_name')} /></div>
          <div><label className="label">Parent mobile</label><input className="input" inputMode="tel" value={f.parent_mobile} onChange={set('parent_mobile')} /></div>
          <div className="sm:col-span-3"><label className="label">Address</label><textarea className="input h-20" value={f.address} onChange={set('address')} /></div>
          <div><label className="label">LinkedIn</label><input className="input" type="url" placeholder="https://" value={f.linkedin} onChange={set('linkedin')} /></div>
          <div><label className="label">GitHub</label><input className="input" type="url" placeholder="https://" value={f.github} onChange={set('github')} /></div>
        </fieldset>
        {msg && <p className="sm:col-span-3 text-sm text-amber-200">{msg}</p>}
        {!locked && <div className="sm:col-span-3"><button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button></div>}
        {locked && <p className="sm:col-span-3 text-xs text-vs-mute">An admin verified this. Ask your placement cell to unlock it if something changed.</p>}
      </form>
    </div>
  )
}

// ---------- Marks ----------------------------------------------------------------
function MarksTab() {
  const { profile, marks, reload } = useStudentData()
  const by = (t: Term) => marks.find(m => m.term === t)
  const sems = TERMS.filter(t => !isSchoolTerm(t)).map(t => by(t)).filter((m): m is Marks => !!m && m.score != null)
  return (
    <div className="space-y-4">
      <section className="grid md:grid-cols-2 gap-4">
        {(['class10', 'class12'] as const).map(t => <SchoolMarks key={t} term={t} row={by(t)} userId={profile!.id} email={profile!.email.toLowerCase()} onSaved={reload} />)}
      </section>
      <section className="card">
        <div className="flex items-center gap-2 mb-3">
          <h2 className="font-semibold">Semester results</h2>
          {sems.length > 0 && <span className="pill-info">Average SGPA {mean(sems.map(s => s.score))}</span>}
        </div>
        <div className="overflow-auto"><table className="table min-w-[480px]">
          <thead><tr><th>Semester</th><th>SGPA</th><th>Backlogs</th><th>Trend</th></tr></thead>
          <tbody>{TERMS.filter(t => !isSchoolTerm(t)).map(t => {
            const m = by(t)
            return (
              <tr key={t}><td>{termLabel(t)}</td><td>{m?.score ?? '—'}</td><td>{m ? m.backlogs : '—'}</td>
                <td>{m?.score != null && <div className="h-2 rounded bg-vs-panel w-40"><div className="h-2 rounded bg-vs-accent" style={{ width: `${Math.min(100, m.score * 10)}%` }} /></div>}</td></tr>
            )
          })}</tbody>
        </table></div>
        <p className="text-xs text-vs-mute mt-2">Semester results are uploaded by the college.</p>
      </section>
    </div>
  )
}

function SchoolMarks({ term, row, userId, email, onSaved }: { term: 'class10' | 'class12'; row?: Marks; userId: string; email: string; onSaved: () => void }) {
  const [f, setF] = useState({ score: row?.score?.toString() ?? '', board: row?.board ?? '', year: row?.passing_year?.toString() ?? '' })
  const [file, setFile] = useState<File | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const approved = row?.status === 'approved'

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const score = Number(f.score)
    if (!(score >= 0 && score <= 100)) return setErr('Percentage must be between 0 and 100.')
    if (!file && !row?.proof_path) return setErr('Attach your marksheet (PDF).')
    setBusy(true)
    try {
      const proof_path = file ? await uploadPdf(userId, 'marks', file) : row!.proof_path
      const { error } = await supabase.from('ip_marks').upsert({
        email, term, score, board: f.board.trim(), passing_year: f.year ? Number(f.year) : null, proof_path,
        status: 'pending', review_note: '', reviewed_by: null, reviewed_at: null, updated_at: new Date().toISOString(),
      }, { onConflict: 'email,term' })
      if (error) throw new Error(error.message)
      onSaved()
    } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }

  return (
    <form onSubmit={save} className="card space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="font-semibold">{termLabel(term)}</h2>
        {row && <StatusPill status={row.status} note={row.review_note} />}
        {row?.proof_path && <button type="button" className="btn-sm ml-auto" onClick={() => openFile(row.proof_path)}>Marksheet</button>}
      </div>
      {row?.status === 'rejected' && row.review_note && <p className="text-xs text-rose-200">{row.review_note}</p>}
      <fieldset disabled={approved} className="grid grid-cols-3 gap-2">
        <div><label className="label">Percentage</label><input className="input" type="number" step="0.01" min={0} max={100} value={f.score} onChange={e => setF({ ...f, score: e.target.value })} required /></div>
        <div><label className="label">Board</label><input className="input" value={f.board} onChange={e => setF({ ...f, board: e.target.value })} placeholder="CBSE" /></div>
        <div><label className="label">Year</label><input className="input" type="number" min={2000} max={2100} value={f.year} onChange={e => setF({ ...f, year: e.target.value })} /></div>
        <div className="col-span-3"><label className="label">Marksheet (PDF)</label><input type="file" accept="application/pdf" className="text-sm" onChange={e => setFile(e.target.files?.[0] ?? null)} /></div>
      </fieldset>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      {!approved && <button className="btn" disabled={busy}>{busy ? 'Saving…' : row ? 'Resubmit for approval' : 'Submit for approval'}</button>}
    </form>
  )
}
