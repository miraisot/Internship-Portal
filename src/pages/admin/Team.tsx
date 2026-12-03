import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate } from '../../lib/useStudentData'
import { CAMPUSES, type Campus, type CampusAdmin, type Coordinator } from '../../lib/types'

// Super admins only. Two staff roles, neither needs an account yet:
//  * college admin: their college's students, exceptions, cycles, applicants, positions
//  * placement coordinator: companies, calls, positions and placements for every college
export default function Team() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<CampusAdmin[]>([])
  const [coords, setCoords] = useState<Coordinator[]>([])
  const [email, setEmail] = useState('')
  const [campus, setCampus] = useState<Campus>('Hi-Tech')
  const [coordEmail, setCoordEmail] = useState('')
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    const [a, c] = await Promise.all([
      supabase.from('ip_campus_admins').select('*').order('campus').order('email'),
      supabase.from('ip_coordinators').select('*').order('email'),
    ])
    if (a.error || c.error) setErr((a.error ?? c.error)!.message)
    setRows((a.data as CampusAdmin[]) ?? []); setCoords((c.data as Coordinator[]) ?? [])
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
  async function addCoord(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_coordinators')
      .upsert({ email: coordEmail.trim().toLowerCase(), added_by: profile!.id }, { onConflict: 'email' })
    if (error) return setErr(error.message)
    setCoordEmail(''); load()
  }
  async function removeCoord(e: string) {
    if (!confirm(`Remove ${e} as a placement coordinator?`)) return
    const { error } = await supabase.from('ip_coordinators').delete().eq('email', e)
    if (error) setErr(error.message); load()
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <h1 className="text-lg font-semibold">Team</h1>
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <section className="card space-y-3">
        <h2 className="font-semibold">Placement coordinators</h2>
        <p className="text-sm text-vs-mute">Run company outreach and placements for every college: the dashboard, companies, calls and follow-ups, positions and applicants. They can see who is in the talent pool, but not student records, exceptions or selection cycles.</p>
        <form onSubmit={addCoord} className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[14rem]"><label className="label">Email</label><input className="input" type="email" value={coordEmail} onChange={e => setCoordEmail(e.target.value)} required /></div>
          <button className="btn">Add</button>
        </form>
        {coords.length === 0 ? <p className="text-sm text-vs-mute">No coordinators yet.</p> : (
          <table className="table">
            <thead><tr><th>Email</th><th>Added</th><th></th></tr></thead>
            <tbody>{coords.map(r => (
              <tr key={r.email}><td>{r.email}</td><td>{fmtDate(r.created_at)}</td>
                <td className="text-right"><button className="btn-sm" onClick={() => removeCoord(r.email)}>Remove</button></td></tr>
            ))}</tbody>
          </table>)}
      </section>

      <section className="card space-y-3">
        <h2 className="font-semibold">College admins</h2>
        <p className="text-sm text-vs-mute">A college admin sees and manages only their own college: student records, exceptions, cycles, applicants and positions. Web-Evaluator admins see every college.</p>
        <form onSubmit={add} className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[14rem]"><label className="label">Email</label><input className="input" type="email" value={email} onChange={e => setEmail(e.target.value)} required /></div>
          <div><label className="label">College</label>
            <select className="input" value={campus} onChange={e => setCampus(e.target.value as Campus)}>{CAMPUSES.map(c => <option key={c}>{c}</option>)}</select></div>
          <button className="btn">Add</button>
        </form>
        {rows.length === 0 ? <p className="text-sm text-vs-mute">No college admins yet.</p> : (
          <table className="table">
            <thead><tr><th>Email</th><th>College</th><th>Added</th><th></th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.email}><td>{r.email}</td><td>{r.campus}</td><td>{fmtDate(r.created_at)}</td>
                <td className="text-right"><button className="btn-sm" onClick={() => remove(r.email)}>Remove</button></td></tr>
            ))}</tbody>
          </table>)}
      </section>
    </div>
  )
}
