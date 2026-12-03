import { FormEvent, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/useStudentData'
import { CAMPUSES, type Campus, type Company, type Position, type PositionApplication } from '../../lib/types'
import { useAuth } from '../../lib/auth'
import CampusFilter from '../../components/CampusFilter'

const campusLabel = (c: Campus[]) => (c.length ? c.join(', ') : 'All colleges')

const STATUSES: PositionApplication['status'][] = ['applied', 'shortlisted', 'offered', 'accepted', 'rejected', 'withdrawn']
const blank = { company_id: '', company: '', role: '', description: '', location: '', stipend: '', apply_by: '' }

export default function AdminPositions() {
  const { staff } = useAuth()
  const fixedCampus = staff.super ? null : staff.admin_campus
  const [campuses, setCampuses] = useState<Campus[]>(fixedCampus ? [fixedCampus] : [])
  const [view, setView] = useState<Campus | ''>('')
  const [positions, setPositions] = useState<Position[]>([])
  const [apps, setApps] = useState<PositionApplication[]>([])
  const [companies, setCompanies] = useState<Pick<Company, 'id' | 'name'>[]>([])
  const [form, setForm] = useState(blank)
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    const [p, a, c] = await Promise.all([
      supabase.from('ip_positions').select('*').order('created_at', { ascending: false }),
      supabase.from('ip_position_applications').select('*').order('created_at'),
      supabase.from('ip_companies').select('id, name').order('name'),
    ])
    setCompanies((c.data as typeof companies) ?? [])
    setPositions((p.data as Position[]) ?? []); setApps((a.data as PositionApplication[]) ?? [])
  }
  useEffect(() => { load() }, [])

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_positions').insert({ ...form, company_id: form.company_id || null, apply_by: form.apply_by || null, campuses: fixedCampus ? [fixedCampus] : campuses })
    if (error) return setErr(error.message)
    setForm(blank); load()
  }
  async function toggle(p: Position) {
    await supabase.from('ip_positions').update({ status: p.status === 'open' ? 'closed' : 'open' }).eq('id', p.id); load()
  }
  async function setStatus(id: string, status: PositionApplication['status']) {
    const { error } = await supabase.from('ip_position_applications').update({ status }).eq('id', id)
    if (error) setErr(error.message); load()
  }

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  return (
    <div className="space-y-6">
      <form onSubmit={create} className="card grid sm:grid-cols-3 gap-3">
        <h1 className="text-lg font-semibold sm:col-span-3">Post a position</h1>
        <div><label className="label">Company</label>
          {companies.length > 0 && (
            <select className="input mb-1" value={form.company_id}
              onChange={e => setForm({ ...form, company_id: e.target.value, company: companies.find(c => c.id === e.target.value)?.name ?? form.company })}>
              <option value="">— not in the pipeline —</option>
              {companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>)}
          {!form.company_id && <input className="input" placeholder="Company name" value={form.company} onChange={set('company')} required />}
        </div>
        <div><label className="label">Role</label><input className="input" value={form.role} onChange={set('role')} required /></div>
        <div><label className="label">Apply by</label><input className="input" type="date" value={form.apply_by} onChange={set('apply_by')} /></div>
        <div><label className="label">Location</label><input className="input" value={form.location} onChange={set('location')} /></div>
        <div><label className="label">Stipend</label><input className="input" value={form.stipend} onChange={set('stipend')} /></div>
        <div className="sm:col-span-3"><label className="label">Open to</label>
          {fixedCampus ? <p className="text-sm">{fixedCampus} students</p> : (
            <div className="flex flex-wrap gap-4 text-sm">
              {CAMPUSES.map(c => (
                <label key={c} className="flex gap-1.5 items-center">
                  <input type="checkbox" checked={campuses.includes(c)}
                    onChange={e => setCampuses(e.target.checked ? [...campuses, c] : campuses.filter(x => x !== c))} />{c}
                </label>))}
              <span className="text-xs text-vs-mute">{campuses.length ? '' : 'None ticked = all colleges'}</span>
            </div>)}
        </div>
        <div className="sm:col-span-3"><label className="label">Description</label><textarea className="input h-24" value={form.description} onChange={set('description')} /></div>
        {err && <p className="text-sm text-rose-300 sm:col-span-3">{err}</p>}
        <div><button className="btn">Post</button></div>
      </form>

      {!fixedCampus && <div className="flex justify-end"><CampusFilter value={view} onChange={setView} /></div>}
      {positions.filter(p => !view || !p.campuses.length || p.campuses.includes(view)).map(p => {
        const list = apps.filter(a => a.position_id === p.id)
        return (
          <section key={p.id} className="card space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{p.role} · {p.company_id
                ? <Link className="underline" to={`/admin/companies/${p.company_id}`}>{p.company}</Link> : p.company}</h2>
              <span className={p.status === 'open' ? 'pill-ok' : 'pill-mute'}>{p.status}</span>
              <span className="pill-info">{campusLabel(p.campuses)}</span>
              <span className="text-xs text-vs-mute">{p.apply_by ? `apply by ${fmtDate(p.apply_by)}` : ''}</span>
              <button className="btn-sm ml-auto" onClick={() => toggle(p)}>{p.status === 'open' ? 'Close' : 'Reopen'}</button>
            </div>
            {list.length === 0 ? <p className="text-sm text-vs-mute">No applicants yet.</p> : (
              <table className="table"><thead><tr><th>Student</th><th>Applied</th><th>Status</th></tr></thead>
                <tbody>{list.map(a => (
                  <tr key={a.id}><td>{a.email}</td><td>{fmtDate(a.created_at)}</td>
                    <td><select className="input max-w-[10rem]" value={a.status} onChange={e => setStatus(a.id, e.target.value as PositionApplication['status'])}>
                      {STATUSES.map(s => <option key={s}>{s}</option>)}</select></td></tr>
                ))}</tbody></table>
            )}
            <p className="text-xs text-vs-mute">Setting a student to "accepted" removes them from the talent pool automatically.</p>
          </section>
        )
      })}
    </div>
  )
}
