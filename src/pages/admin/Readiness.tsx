import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAdminCampus } from '../../lib/adminCampus'
import { PostCard } from '../student/Readiness'
import { CAMPUSES, READINESS_LABELS, type Campus, type ReadinessPost } from '../../lib/types'

const blank = { kind: 'course' as ReadinessPost['kind'], title: '', body: '', link: '', years: [] as number[] }

/** Courses, eligibility criteria and announcements for students. */
export default function AdminReadiness() {
  const { profile, staff } = useAuth()
  const fixedCampus = staff.super ? null : staff.admin_campus
  const { campus: view, openTo } = useAdminCampus()
  const [posts, setPosts] = useState<ReadinessPost[]>([])
  const [form, setForm] = useState(blank)
  const [campuses, setCampuses] = useState<Campus[]>(fixedCampus ? [fixedCampus] : view ? [view] : [])
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    const { data, error } = await supabase.from('ip_readiness_posts').select('*').order('created_at', { ascending: false })
    if (error) setErr(error.message); setPosts((data as ReadinessPost[]) ?? [])
  }
  useEffect(() => { load() }, [])

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_readiness_posts').insert({ ...form, title: form.title.trim(), link: form.link.trim(), campuses: fixedCampus ? [fixedCampus] : campuses, created_by: profile!.id })
    if (error) return setErr(error.message)
    setForm(blank); load()
  }
  async function remove(p: ReadinessPost) {
    if (!confirm(`Delete "${p.title}"?`)) return
    const { error } = await supabase.from('ip_readiness_posts').delete().eq('id', p.id)
    if (error) setErr(error.message); load()
  }
  const mine = (p: ReadinessPost) => staff.super || (p.campuses.length === 1 && p.campuses[0] === staff.admin_campus)

  return (
    <div className="space-y-6">
      <form onSubmit={create} className="card grid sm:grid-cols-3 gap-3">
        <h1 className="text-lg font-semibold sm:col-span-3">Post to placement readiness</h1>
        <div><label className="label">Type</label>
          <select className="input" value={form.kind} onChange={e => setForm({ ...form, kind: e.target.value as ReadinessPost['kind'] })}>
            {Object.entries(READINESS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="sm:col-span-2"><label className="label">Title</label><input className="input" value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} required /></div>
        <div className="sm:col-span-3"><label className="label">Details</label><textarea className="input h-24" value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} /></div>
        <div className="sm:col-span-3"><label className="label">Link (course, form, document)</label><input className="input" type="url" placeholder="https://" value={form.link} onChange={e => setForm({ ...form, link: e.target.value })} /></div>
        <div><label className="label">For years (none = all)</label>
          <div className="flex gap-3 text-sm">{[1, 2, 3, 4].map(y => (
            <label key={y} className="flex gap-1 items-center"><input type="checkbox" checked={form.years.includes(y)} onChange={e => setForm({ ...form, years: e.target.checked ? [...form.years, y] : form.years.filter(x => x !== y) })} />{y}</label>
          ))}</div></div>
        <div className="sm:col-span-2"><label className="label">For colleges</label>
          {fixedCampus ? <p className="text-sm">{fixedCampus}</p> : (
            <div className="flex flex-wrap gap-3 text-sm">{CAMPUSES.map(c => (
              <label key={c} className="flex gap-1 items-center"><input type="checkbox" checked={campuses.includes(c)} onChange={e => setCampuses(e.target.checked ? [...campuses, c] : campuses.filter(x => x !== c))} />{c}</label>
            ))}<span className="text-xs text-vs-mute">{campuses.length ? '' : 'None ticked = all colleges'}</span></div>)}
        </div>
        {err && <p className="sm:col-span-3 text-sm text-rose-300">{err}</p>}
        <div><button className="btn">Post</button></div>
      </form>

      {posts.filter(p => openTo(p.campuses)).map(p => (
        <PostCard key={p.id} p={p} actions={<>
          <span className="pill-mute">{p.campuses.length ? p.campuses.join(', ') : 'All colleges'}{p.years.length ? ` · Year ${[...p.years].sort().join(', ')}` : ''}</span>
          {mine(p) && <button className="btn-sm" onClick={() => remove(p)}>Delete</button>}
        </>} />
      ))}
    </div>
  )
}
