import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDateTime } from '../../lib/useStudentData'
import { POLICY } from '../../lib/policy'
import { CAMPUSES, type Campus, type Cycle } from '../../lib/types'
import { useAuth } from '../../lib/auth'
import CampusFilter from '../../components/CampusFilter'

const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)

export default function Cycles() {
  const { staff } = useAuth()
  const fixedCampus = staff.super ? null : staff.admin_campus
  const [view, setView] = useState<Campus | ''>('')
  const [campus, setCampus] = useState<Campus | ''>(fixedCampus ?? '')
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [form, setForm] = useState({ name: '', apply_until: '', test_starts_at: '', test_ends_at: '' })
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    const [c, a] = await Promise.all([
      supabase.from('ip_cycles').select('*').order('test_starts_at', { ascending: false }),
      supabase.from('ip_applications').select('cycle_id'),
    ])
    const list = (c.data as Cycle[]) ?? []
    setCycles(list)
    const n: Record<string, number> = {}
    for (const r of a.data ?? []) n[r.cycle_id] = (n[r.cycle_id] ?? 0) + 1
    setCounts(n)
    // Suggest the next cycle POLICY.cycleDays after the latest one
    const last = list[0] ? new Date(list[0].test_starts_at) : new Date()
    const next = list[0] ? new Date(last.getTime() + POLICY.cycleDays * 864e5) : new Date(Date.now() + 14 * 864e5)
    setForm(f => f.name ? f : {
      name: `Cycle ${list.length + 1}`,
      apply_until: local(new Date(next.getTime() - 3 * 864e5)),
      test_starts_at: local(next),
      test_ends_at: local(new Date(next.getTime() + 3 * 3600e3)),
    })
  }
  useEffect(() => { load() }, [])

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const iso = (s: string) => new Date(s).toISOString()
    if (!campus) return setErr('Pick the college this cycle is for.')
    const { error } = await supabase.from('ip_cycles').insert({
      campus, name: form.name, apply_until: iso(form.apply_until), test_starts_at: iso(form.test_starts_at), test_ends_at: iso(form.test_ends_at),
    })
    if (error) return setErr(error.message)
    setForm({ name: '', apply_until: '', test_starts_at: '', test_ends_at: '' }); load()
  }

  return (
    <div className="space-y-6">
      <section className="card">
        <div className="flex items-center gap-2 mb-3">
          <h1 className="text-lg font-semibold">Selection cycles</h1>
          {staff.super && <span className="ml-auto"><CampusFilter value={view} onChange={setView} /></span>}
        </div>
        <table className="table">
          <thead><tr><th>Cycle</th><th>College</th><th>Applications close</th><th>Tests</th><th>Applicants</th><th>Status</th></tr></thead>
          <tbody>{cycles.filter(c => !view || c.campus === view).map(c => (
            <tr key={c.id}>
              <td><Link className="text-vs-accent" to={`/admin/cycles/${c.id}`}>{c.name}</Link></td>
              <td>{c.campus ?? '—'}</td>
              <td>{fmtDateTime(c.apply_until)}</td><td>{fmtDateTime(c.test_starts_at)}</td>
              <td>{counts[c.id] ?? 0}</td><td><span className="pill-mute capitalize">{c.status}</span></td>
            </tr>
          ))}</tbody>
        </table>
        {cycles.length === 0 && <p className="text-sm text-vs-mute mt-2">No cycles yet.</p>}
      </section>

      <form onSubmit={create} className="card grid sm:grid-cols-4 gap-3 items-end">
        <h2 className="font-semibold sm:col-span-4">New cycle <span className="text-xs text-vs-mute font-normal">(dates default to {POLICY.cycleDays} days after the last cycle)</span></h2>
        <div className="sm:col-span-4"><label className="label">College</label>
          {fixedCampus ? <p className="text-sm">{fixedCampus}</p> : (
            <select className="input max-w-[12rem]" value={campus} onChange={e => setCampus(e.target.value as Campus | '')} required>
              <option value="">Choose…</option>{CAMPUSES.map(c => <option key={c}>{c}</option>)}
            </select>)}
        </div>
        <div><label className="label">Name</label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required /></div>
        <div><label className="label">Applications close</label><input className="input" type="datetime-local" value={form.apply_until} onChange={e => setForm({ ...form, apply_until: e.target.value })} required /></div>
        <div><label className="label">Tests start</label><input className="input" type="datetime-local" value={form.test_starts_at} onChange={e => setForm({ ...form, test_starts_at: e.target.value })} required /></div>
        <div><label className="label">Tests end</label><input className="input" type="datetime-local" value={form.test_ends_at} onChange={e => setForm({ ...form, test_ends_at: e.target.value })} required /></div>
        {err && <p className="text-sm text-rose-300 sm:col-span-4">{err}</p>}
        <div className="sm:col-span-4"><button className="btn">Create cycle</button></div>
      </form>
    </div>
  )
}
