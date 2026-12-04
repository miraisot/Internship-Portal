import { FormEvent, useEffect, useMemo, useState } from 'react'
import { supabase, fetchAll } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAdminCampus } from '../../lib/adminCampus'
import { fmtDate } from '../../lib/useStudentData'
import { mean } from '../../lib/pipeline'
import { CAMPUSES, type Assessment, type AssessmentScore, type Campus, type StudentRecord } from '../../lib/types'

/** Placement skilling assessments: create one, then enter marks for its students. */
export default function AdminAssessments() {
  const { staff } = useAuth()
  const fixedCampus = staff.super ? null : staff.admin_campus
  const { campus: view } = useAdminCampus()
  const [list, setList] = useState<Assessment[]>([])
  const [records, setRecords] = useState<Pick<StudentRecord, 'email' | 'name' | 'uid' | 'campus' | 'batch'>[]>([])
  const [form, setForm] = useState({ name: '', category: '', max_marks: '100', held_on: '', campus: (fixedCampus ?? (view || 'Hi-Tech')) as Campus, batch: '' })
  const [sel, setSel] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  async function load() {
    try {
      const [a, r] = await Promise.all([
        supabase.from('ip_assessments').select('*').order('created_at', { ascending: false }),
        fetchAll<StudentRecord>((x, y) => supabase.from('ip_student_records').select('email, name, uid, campus, batch').order('name').range(x, y)),
      ])
      if (a.error) throw new Error(a.error.message)
      setList((a.data as Assessment[]) ?? []); setRecords(r)
    } catch (e) { setErr((e as Error).message) }
  }
  useEffect(() => { load() }, [])
  const batches = useMemo(() => [...new Set(records.filter(r => r.campus === form.campus).map(r => r.batch).filter(Boolean))].sort() as string[], [records, form.campus])

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { data, error } = await supabase.from('ip_assessments').insert({ ...form, max_marks: Number(form.max_marks) || 100, held_on: form.held_on || null }).select().single()
    if (error) return setErr(error.message)
    setForm({ ...form, name: '', category: '' }); await load(); setSel((data as Assessment).id)
  }

  const current = list.find(a => a.id === sel)
  return (
    <div className="space-y-6">
      <form onSubmit={create} className="card grid sm:grid-cols-6 gap-3 items-end">
        <h1 className="text-lg font-semibold sm:col-span-6">New skilling assessment</h1>
        <div className="sm:col-span-2"><label className="label">Name</label><input className="input" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} required placeholder="Aptitude test 1" /></div>
        <div><label className="label">Category</label><input className="input" value={form.category} onChange={e => setForm({ ...form, category: e.target.value })} placeholder="Aptitude / DSA" /></div>
        <div><label className="label">Max marks</label><input className="input" type="number" min={1} value={form.max_marks} onChange={e => setForm({ ...form, max_marks: e.target.value })} /></div>
        <div><label className="label">Date</label><input className="input" type="date" value={form.held_on} onChange={e => setForm({ ...form, held_on: e.target.value })} /></div>
        <div><label className="label">College</label>
          {fixedCampus ? <p className="text-sm py-1">{fixedCampus}</p> : (
            <select className="input" value={form.campus} onChange={e => setForm({ ...form, campus: e.target.value as Campus, batch: '' })}>{CAMPUSES.map(c => <option key={c}>{c}</option>)}</select>)}</div>
        <div><label className="label">Batch</label>
          <select className="input" value={form.batch} onChange={e => setForm({ ...form, batch: e.target.value })}>
            <option value="">All batches</option>{batches.map(b => <option key={b}>{b}</option>)}</select></div>
        <div><button className="btn">Create</button></div>
        {err && <p className="sm:col-span-6 text-sm text-rose-300">{err}</p>}
      </form>

      <section className="card space-y-3">
        <div className="flex flex-wrap gap-2 items-center">
          <h2 className="font-semibold">Enter marks</h2>
          <select className="input max-w-sm" value={sel ?? ''} onChange={e => setSel(e.target.value || null)}>
            <option value="">Choose an assessment…</option>
            {list.filter(a => !view || a.campus === view).map(a => <option key={a.id} value={a.id}>{a.name} · {a.campus}{a.batch ? ` ${a.batch}` : ''} · {fmtDate(a.held_on)}</option>)}
          </select>
        </div>
        {current && <MarksSheet a={current} students={records.filter(r => r.campus === current.campus && (!current.batch || r.batch === current.batch))} />}
      </section>
    </div>
  )
}

function MarksSheet({ a, students }: { a: Assessment; students: Pick<StudentRecord, 'email' | 'name' | 'uid'>[] }) {
  const [scores, setScores] = useState<Record<string, string>>({})
  const [saved, setSaved] = useState<Record<string, string>>({})
  const [msg, setMsg] = useState<string | null>(null)
  const [q, setQ] = useState('')

  useEffect(() => {
    fetchAll<AssessmentScore>((x, y) => supabase.from('ip_assessment_scores').select('*').eq('assessment_id', a.id).range(x, y)).then(rows => {
      const m = Object.fromEntries(rows.map(r => [r.email.toLowerCase(), r.marks == null ? '' : String(r.marks)]))
      setScores(m); setSaved(m)
    })
  }, [a.id])

  const changed = Object.keys(scores).filter(e => scores[e] !== (saved[e] ?? ''))
  async function save() {
    setMsg(null)
    const bad = changed.find(e => scores[e] !== '' && !(Number(scores[e]) >= 0 && Number(scores[e]) <= a.max_marks))
    if (bad) return setMsg(`${bad}: marks must be 0–${a.max_marks}.`)
    const rows = changed.map(e => ({ assessment_id: a.id, email: e, marks: scores[e] === '' ? null : Number(scores[e]), updated_at: new Date().toISOString() }))
    const { error } = await supabase.from('ip_assessment_scores').upsert(rows, { onConflict: 'assessment_id,email' })
    if (error) return setMsg(error.message)
    setSaved({ ...scores }); setMsg(`Saved ${rows.length} marks.`)
  }

  const avg = mean(Object.values(saved).filter(v => v !== '').map(Number))
  const shown = students.filter(s => !q || `${s.name} ${s.email} ${s.uid}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2 items-center text-sm">
        <span className="pill-info">{students.length} students</span>
        {avg != null && <span className="pill-mute">Average {avg} / {a.max_marks}</span>}
        <input className="input max-w-xs ml-auto" placeholder="Search" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn" disabled={!changed.length} onClick={save}>Save {changed.length || ''}</button>
      </div>
      {msg && <p className="text-sm text-amber-200">{msg}</p>}
      <div className="overflow-auto max-h-[60vh]"><table className="table min-w-[480px]">
        <thead><tr><th>Student</th><th>Marks / {a.max_marks}</th></tr></thead>
        <tbody>{shown.map(s => {
          const e = s.email.toLowerCase()
          return (
            <tr key={e}><td>{s.name ?? e}<div className="text-xs text-vs-mute">{e}{s.uid ? ` · ${s.uid}` : ''}</div></td>
              <td><input className="input max-w-[7rem]" type="number" step="0.5" min={0} max={a.max_marks} value={scores[e] ?? ''} onChange={ev => setScores({ ...scores, [e]: ev.target.value })} /></td></tr>
          )
        })}</tbody>
      </table></div>
    </div>
  )
}
