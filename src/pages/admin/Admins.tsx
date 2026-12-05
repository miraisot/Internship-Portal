import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/useStudentData'
import { ADMIN_ROLE_LABELS, CAMPUSES, type AdminRole, type Campus, type CampusAdmin } from '../../lib/types'

const ROLE_HELP: Record<AdminRole, string> = {
  special: 'Every college. Manages admins, sees all data, edits the hiring pipeline, deletes any data.',
  approved: 'One or more colleges. Everything a college admin does, plus editing HR call details and the hiring pipeline (drives, rounds, results), and deleting student data of their colleges.',
  college: 'One or more colleges. Records, approvals, readiness and assessments. Hiring pipeline is view-only. Cannot delete student data.',
}

/** An admin's colleges; falls back to the single college column before the database update. */
const collegesOfRow = (r: CampusAdmin): Campus[] => (r.campuses?.length ? r.campuses : r.campus ? [r.campus] : [])

// Special admins only. Web-Evaluator admins are NOT portal admins unless added here.
export default function Admins() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<CampusAdmin[]>([])
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<AdminRole>('college')
  const [colleges, setColleges] = useState<Campus[]>(['Hi-Tech'])
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('ip_campus_admins').select('*').order('role').order('campus').order('email')
    if (error) setErr(error.message); setRows((data as CampusAdmin[]) ?? [])
  }
  useEffect(() => { load() }, [])

  async function add(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const picked = CAMPUSES.filter(c => colleges.includes(c))
    if (role !== 'special' && picked.length === 0) return setErr('Tick at least one college.')
    const special = role === 'special'
    const { error } = await supabase.from('ip_campus_admins').upsert(
      { email: email.trim().toLowerCase(), role, campus: special ? null : picked[0], campuses: special ? [] : picked, added_by: profile!.id },
      { onConflict: 'email' })
    if (error) return setErr(error.message)
    setEmail(''); setColleges(['Hi-Tech']); load()
  }
  function edit(r: CampusAdmin) {
    setErr(null); setEmail(r.email); setRole(r.role)
    setColleges(collegesOfRow(r).length ? collegesOfRow(r) : ['Hi-Tech'])
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const toggle = (c: Campus) => setColleges(cs => (cs.includes(c) ? cs.filter(x => x !== c) : [...cs, c]))
  async function remove(r: CampusAdmin) {
    if (r.email === profile?.email.toLowerCase()) return setErr("You can't remove yourself.")
    if (r.role === 'special' && rows.filter(x => x.role === 'special').length <= 1) return setErr('Keep at least one special admin.')
    if (!confirm(`Remove ${r.email} (${ADMIN_ROLE_LABELS[r.role]})?`)) return
    const { error } = await supabase.from('ip_campus_admins').delete().eq('email', r.email)
    if (error) setErr(error.message); load()
  }

  return (
    <div className="space-y-6 max-w-4xl">
      <form onSubmit={add} className="card space-y-3">
        <h1 className="text-lg font-semibold">Portal admins</h1>
        <ul className="text-sm text-vs-mute space-y-1">
          {(Object.keys(ROLE_HELP) as AdminRole[]).map(r => <li key={r}><b className="text-vs-text">{ADMIN_ROLE_LABELS[r]}:</b> {ROLE_HELP[r]}</li>)}
          <li>Web-Evaluator admins get no portal access unless they are added here.</li>
        </ul>
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[14rem]"><label className="label">Email</label><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
          <div><label className="label">Role</label>
            <select className="input" value={role} onChange={e => setRole(e.target.value as AdminRole)}>
              {(Object.keys(ADMIN_ROLE_LABELS) as AdminRole[]).map(r => <option key={r} value={r}>{ADMIN_ROLE_LABELS[r]}</option>)}</select></div>
          {role !== 'special' && <fieldset><legend className="label">Colleges</legend>
            <div className="flex flex-wrap gap-3 text-sm h-10 items-center">{CAMPUSES.map(c => (
              <label key={c} className="inline-flex items-center gap-1.5"><input type="checkbox" checked={colleges.includes(c)} onChange={() => toggle(c)} />{c}</label>
            ))}</div></fieldset>}
          <button className="btn">Add / update</button>
        </div>
        <p className="text-xs text-vs-mute">To change an existing admin's role or colleges, press Edit on their row, change it here and press Add / update.</p>
        {err && <p className="text-sm text-rose-300">{err}</p>}
      </form>

      <section className="card">
        {rows.length === 0 ? <p className="text-sm text-vs-mute">No admins yet.</p> : (
          <div className="overflow-auto"><table className="table min-w-[520px]">
            <thead><tr><th>Email</th><th>Role</th><th>Colleges</th><th>Added</th><th></th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.email}><td>{r.email}</td>
                <td><span className={r.role === 'special' ? 'pill-warn' : r.role === 'approved' ? 'pill-info' : 'pill-mute'}>{ADMIN_ROLE_LABELS[r.role]}</span></td>
                <td>{r.role === 'special' ? 'All colleges' : collegesOfRow(r).join(', ') || '—'}</td><td>{fmtDate(r.created_at)}</td>
                <td className="text-right whitespace-nowrap"><button className="btn-sm" onClick={() => edit(r)}>Edit</button> <button className="btn-sm" onClick={() => remove(r)}>Remove</button></td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </div>
  )
}
