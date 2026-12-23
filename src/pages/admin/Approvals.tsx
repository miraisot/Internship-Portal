import { useEffect, useMemo, useState } from 'react'
import { supabase, fetchAll, openFile } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useUrlFilters } from '../../lib/useUrlFilters'
import { useAdminCampus } from '../../lib/adminCampus'
import { fmtDate } from '../../lib/useStudentData'
import { StatusPill } from '../student/Profile'
import {
  GENDER_LABELS, RESIDENCE_LABELS, termLabel,
  type Marks, type ReviewStatus, type StudentDocument, type StudentProfile, type StudentRecord,
} from '../../lib/types'

type Tab = 'documents' | 'marks' | 'profiles'
type Who = Pick<StudentRecord, 'email' | 'name' | 'uid' | 'campus' | 'batch'>

/** Certificate, Class 10/12 marks and personal-info approvals. Every decision is audit-logged. Resumes need no approval: they are listed under "All" to open. */
export default function Approvals() {
  const { profile } = useAuth()
  const url = useUrlFilters()
  const tab: Tab = url.pick('tab', { documents: 1, marks: 1, profiles: 1 }) || 'documents'
  const [onlyPending, setOnlyPending] = useState(true)
  const { campus, studentInView } = useAdminCampus()
  const [people, setPeople] = useState<Map<string, Who>>(new Map())
  const [docs, setDocs] = useState<StudentDocument[]>([])
  const [marks, setMarks] = useState<Marks[]>([])
  const [profiles, setProfiles] = useState<StudentProfile[]>([])
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    try {
      const [r, d, m, p] = await Promise.all([
        fetchAll<Who>((a, b) => supabase.from('ip_student_records').select('email, name, uid, campus, batch').range(a, b)),
        fetchAll<StudentDocument>((a, b) => supabase.from('ip_documents').select('*').order('created_at', { ascending: false }).range(a, b)),
        fetchAll<Marks>((a, b) => supabase.from('ip_marks').select('*').in('term', ['class10', 'class12']).range(a, b)),
        fetchAll<StudentProfile>((a, b) => supabase.from('ip_student_profiles').select('*').order('updated_at', { ascending: false }).range(a, b)),
      ])
      setPeople(new Map(r.map(x => [x.email.toLowerCase(), x]))); setDocs(d); setMarks(m); setProfiles(p)
    } catch (e) { setErr((e as Error).message) }
  }
  useEffect(() => { load() }, [])

  const inView = (email: string) => studentInView(people.get(email.toLowerCase())?.campus)
  const waiting = (d: StudentDocument) => d.kind !== 'resume' && d.status === 'pending'
  const status = (s: ReviewStatus) => !onlyPending || s === 'pending'
  const shownDocs = useMemo(() => docs.filter(d => inView(d.email) && (!onlyPending || waiting(d))), [docs, campus, onlyPending, people]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownMarks = useMemo(() => marks.filter(d => inView(d.email) && status(d.status)), [marks, campus, onlyPending, people]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownProfiles = useMemo(() => profiles.filter(p => inView(p.email) && (!onlyPending || !p.locked)), [profiles, campus, onlyPending, people]) // eslint-disable-line react-hooks/exhaustive-deps

  const review = { reviewed_by: profile!.id, reviewed_at: new Date().toISOString() }
  async function decideDoc(d: StudentDocument, s: ReviewStatus) {
    const { error } = await supabase.from('ip_documents').update({ status: s, review_note: notes[d.id] ?? '', ...review }).eq('id', d.id)
    if (error) setErr(error.message); load()
  }
  async function decideMarks(m: Marks, s: ReviewStatus) {
    const k = `${m.email}|${m.term}`
    const { error } = await supabase.from('ip_marks').update({ status: s, review_note: notes[k] ?? '', ...review }).eq('email', m.email).eq('term', m.term)
    if (error) setErr(error.message); load()
  }
  async function lockProfile(p: StudentProfile, lock: boolean) {
    const { error } = await supabase.from('ip_student_profiles').update(lock
      ? { locked: true, verified_by: profile!.id, verified_at: new Date().toISOString() }
      : { locked: false, verified_by: null, verified_at: null }).eq('email', p.email)
    if (error) setErr(error.message); load()
  }

  const who = (email: string) => {
    const p = people.get(email.toLowerCase())
    return <>{p?.name ?? email}<div className="text-xs text-vs-mute">{email}{p?.uid ? ` · ${p.uid}` : ''}{p?.batch ? ` · ${p.batch}` : ''}</div></>
  }
  const decision = (key: string, onOk: () => void, onNo: () => void) => (
    <div className="flex flex-wrap gap-2 items-center">
      <input className="input max-w-[12rem]" placeholder="Note (shown to student)" value={notes[key] ?? ''} onChange={e => setNotes({ ...notes, [key]: e.target.value })} />
      <button className="btn-sm" onClick={onOk}>Approve</button>
      <button className="btn-sm" onClick={onNo}>Reject</button>
    </div>
  )

  const counts = { documents: docs.filter(d => waiting(d) && inView(d.email)).length, marks: marks.filter(m => m.status === 'pending' && inView(m.email)).length, profiles: profiles.filter(p => !p.locked && inView(p.email)).length }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold mr-2">Approvals</h1>
        {(['documents', 'marks', 'profiles'] as Tab[]).map(t => (
          <button key={t} className={tab === t ? 'btn' : 'btn-ghost'} onClick={() => url.set('tab', t)}>
            {t === 'documents' ? 'Certificates' : t === 'marks' ? 'Class 10/12 marks' : 'Personal info'} ({counts[t]})
          </button>
        ))}
        <div className="ml-auto flex gap-2">
          <select className="input max-w-[10rem]" value={onlyPending ? 'p' : 'a'} onChange={e => setOnlyPending(e.target.value === 'p')}>
            <option value="p">Pending</option><option value="a">All</option></select>
        </div>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <section className="card overflow-auto">
        {tab === 'documents' && (shownDocs.length === 0 ? <p className="text-sm text-vs-mute">Nothing here.</p> : (
          <table className="table min-w-[820px]">
            <thead><tr><th>Student</th><th>Document</th><th>Uploaded</th><th>Decision</th></tr></thead>
            <tbody>{shownDocs.map(d => (
              <tr key={d.id}><td>{who(d.email)}</td>
                <td><button className="text-vs-accent" onClick={() => openFile(d.path)}>{d.title}</button>
                  <div className="text-xs text-vs-mute capitalize">{d.kind}{d.issued_on ? ` · issued ${fmtDate(d.issued_on)}` : ''}</div></td>
                <td>{fmtDate(d.created_at)}</td>
                <td>{d.kind === 'resume' ? <span className="text-xs text-vs-mute">No approval needed</span> : d.status === 'pending' ? decision(d.id, () => decideDoc(d, 'approved'), () => decideDoc(d, 'rejected')) : <StatusPill status={d.status} note={d.review_note} />}</td></tr>
            ))}</tbody>
          </table>
        ))}

        {tab === 'marks' && (shownMarks.length === 0 ? <p className="text-sm text-vs-mute">Nothing here.</p> : (
          <table className="table min-w-[820px]">
            <thead><tr><th>Student</th><th>Term</th><th>Marks</th><th>Proof</th><th>Decision</th></tr></thead>
            <tbody>{shownMarks.map(m => {
              const k = `${m.email}|${m.term}`
              return (
                <tr key={k}><td>{who(m.email)}</td><td>{termLabel(m.term)}</td>
                  <td>{m.score}%<div className="text-xs text-vs-mute">{[m.board, m.passing_year].filter(Boolean).join(' · ')}</div></td>
                  <td>{m.proof_path ? <button className="text-vs-accent" onClick={() => openFile(m.proof_path)}>Marksheet</button> : '—'}</td>
                  <td>{m.status === 'pending' ? decision(k, () => decideMarks(m, 'approved'), () => decideMarks(m, 'rejected')) : <StatusPill status={m.status} note={m.review_note} />}</td></tr>
              )
            })}</tbody>
          </table>
        ))}

        {tab === 'profiles' && (shownProfiles.length === 0 ? <p className="text-sm text-vs-mute">Nothing here.</p> : (
          <table className="table min-w-[900px]">
            <thead><tr><th>Student</th><th>Gender</th><th>Residence</th><th>Mobile</th><th>Address</th><th>Status</th></tr></thead>
            <tbody>{shownProfiles.map(p => (
              <tr key={p.email}><td>{who(p.email)}</td>
                <td>{p.gender ? GENDER_LABELS[p.gender] : '—'}</td><td>{p.residence ? RESIDENCE_LABELS[p.residence] : '—'}</td>
                <td>{p.mobile || '—'}</td><td className="text-xs max-w-[16rem] whitespace-pre-line">{p.address || '—'}</td>
                <td>{p.locked
                  ? <div className="flex gap-2 items-center"><span className="pill-ok">Verified</span><button className="btn-sm" onClick={() => lockProfile(p, false)}>Unlock</button></div>
                  : <button className="btn-sm" onClick={() => lockProfile(p, true)}>Verify & lock</button>}</td></tr>
            ))}</tbody>
          </table>
        ))}
      </section>
      <p className="text-xs text-vs-mute">Personal info is visible only to admins of the student's college and is never exported to companies unless an admin chooses to include it.</p>
    </div>
  )
}
