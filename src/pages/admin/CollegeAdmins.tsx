import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/useStudentData'
import { CAMPUSES, type Campus, type CampusAdmin } from '../../lib/types'

// Super admins only. A college admin manages only their college's students,
// cycles, exceptions and positions. They need not have an account yet.
export default function CollegeAdmins() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<CampusAdmin[]>([])
  const [email, setEmail] = useState('')
  const [campus, setCampus] = useState<Campus>('Hi-Tech')
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('ip_campus_admins').select('*').order('campus').order('email')
    if (error) setErr(error.message); setRows((data as CampusAdmin[]) ?? [])
  }
  useEffect(() => { load() }, [])

  async function add(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_campus_admins')
      .upsert({ email: email.trim().toLowerCase(), campus, added_by: profile!.id }, { onConflict: 'email' })
    if (error) return setErr(error.message)
    setEmail(''); load()
  }
  async function remove(e: string) {
    if (!confirm(`Remove ${e} as a college admin?`)) return
    const { error } = await supabase.from('ip_campus_admins').delete().eq('email', e)
    if (error) setErr(error.message); load()
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <form onSubmit={add} className="card space-y-3">
        <h1 className="text-lg font-semibold">College admins</h1>
        <p className="text-sm text-vs-mute">A college admin sees and manages only their own college: student records, exceptions, cycles, applicants and positions. Web-Evaluator admins see every college.</p>
        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[14rem]"><label className="label">Email</label><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
          <div><label className="label">College</label>
            <select className="input" value={campus} onChange={e => setCampus(e.target.value as Campus)}>{CAMPUSES.map(c => <option key={c}>{c}</option>)}</select></div>
          <button className="btn">Add</button>
        </div>
        {err && <p className="text-sm text-rose-300">{err}</p>}
      </form>

      <section className="card">
        {rows.length === 0 ? <p className="text-sm text-vs-mute">No college admins yet.</p> : (
          <table className="table">
            <thead><tr><th>Email</th><th>College</th><th>Added</th><th></th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.email}><td>{r.email}</td><td>{r.campus}</td><td>{fmtDate(r.created_at)}</td>
                <td className="text-right"><button className="btn-sm" onClick={() => remove(r.email)}>Remove</button></td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
    </div>
  )
}
