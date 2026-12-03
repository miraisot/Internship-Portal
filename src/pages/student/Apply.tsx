import { FormEvent, useState } from 'react'
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { checkEligibility } from '../../lib/eligibility'
import { useStudentData } from '../../lib/useStudentData'
import { useAuth } from '../../lib/auth'

const CRITERIA = [
  'Each project solves a real problem for named users (no tutorial clones).',
  'Each project is deployed and works end to end at its public URL.',
  'Each repository is public, has my own commit history and a README.',
  'My resume follows the Mirai standard resume format (one page, PDF).',
]

export default function Apply() {
  const { cycleId } = useParams()
  const nav = useNavigate()
  const { profile, record, applications, exceptions, cycles, loading, reload } = useStudentData()
  const { staff } = useAuth()
  const [resume, setResume] = useState<File | null>(null)
  const [f, setF] = useState({ wr: '', wl: '', ar: '', al: '' })
  const [ack, setAck] = useState<boolean[]>(CRITERIA.map(() => false))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  if (loading) return <p className="text-vs-mute">Loading…</p>
  const cycle = cycles.find(c => c.id === cycleId)
  const elig = checkEligibility(record, { applications, exceptions, campus: staff.campus })
  if (!cycle || !elig.eligible) return <Navigate to="/" replace />

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null)
    if (!resume) return setErr('Attach your resume as a PDF.')
    if (resume.type !== 'application/pdf') return setErr('Resume must be a PDF.')
    if (resume.size > 5 * 1024 * 1024) return setErr('Resume must be under 5 MB.')
    setBusy(true)
    const path = `${profile!.id}/${cycle!.id}.pdf`
    const up = await supabase.storage.from('ip-resumes').upload(path, resume, { upsert: true, contentType: 'application/pdf' })
    if (up.error) { setBusy(false); return setErr(up.error.message) }
    const { error } = await supabase.rpc('ip_apply', {
      p_cycle: cycle!.id, p_resume_url: path,
      p_webdev_repo: f.wr.trim(), p_webdev_live: f.wl.trim(), p_agentic_repo: f.ar.trim(), p_agentic_live: f.al.trim(),
    })
    setBusy(false)
    if (error) return setErr(error.message)
    await reload()
    nav('/')
  }

  const url = { type: 'url', required: true, className: 'input', placeholder: 'https://' } as const
  return (
    <form onSubmit={submit} className="card max-w-2xl space-y-5">
      <div>
        <Link to="/" className="text-xs text-vs-mute">← Back</Link>
        <h1 className="text-lg font-semibold mt-1">Apply: {cycle.name}</h1>
        {elig.viaException && <p className="text-xs text-amber-200 mt-1">This application uses your one-time exception.</p>}
      </div>

      <div><label className="label">Resume (PDF, max 5 MB)</label>
        <input type="file" accept="application/pdf" onChange={e => setResume(e.target.files?.[0] ?? null)} className="text-sm" /></div>

      <fieldset className="grid sm:grid-cols-2 gap-3">
        <legend className="text-sm font-medium mb-2">Web Dev project</legend>
        <div><label className="label">Repository</label><input {...url} value={f.wr} onChange={e => setF({ ...f, wr: e.target.value })} /></div>
        <div><label className="label">Live URL</label><input {...url} value={f.wl} onChange={e => setF({ ...f, wl: e.target.value })} /></div>
      </fieldset>
      <fieldset className="grid sm:grid-cols-2 gap-3">
        <legend className="text-sm font-medium mb-2">Agentic AI project</legend>
        <div><label className="label">Repository</label><input {...url} value={f.ar} onChange={e => setF({ ...f, ar: e.target.value })} /></div>
        <div><label className="label">Live URL</label><input {...url} value={f.al} onChange={e => setF({ ...f, al: e.target.value })} /></div>
      </fieldset>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium mb-1">I confirm</legend>
        {CRITERIA.map((c, i) => (
          <label key={c} className="flex gap-2 text-sm">
            <input type="checkbox" checked={ack[i]} onChange={e => setAck(ack.map((v, j) => (j === i ? e.target.checked : v)))} />
            <span>{c}</span>
          </label>
        ))}
      </fieldset>

      {err && <p className="text-sm text-rose-300">{err}</p>}
      <button className="btn" disabled={busy || !ack.every(Boolean)}>{busy ? 'Submitting…' : 'Submit application'}</button>
    </form>
  )
}
