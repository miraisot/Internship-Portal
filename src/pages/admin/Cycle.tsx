import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { safeHref, supabase } from '../../lib/supabase'
import { interviewResult, isoDate, poolWindow, testsResult } from '../../lib/eligibility'
import { listWebEvalProjects, pullScores, pushAssignments } from '../../lib/webEval'
import { fmtDateTime } from '../../lib/useStudentData'
import { POLICY } from '../../lib/policy'
import { STAGE_LABELS, type Application, type Cycle as CycleT, type CycleStatus, type InterviewParts, type Stage, type WebEvalProject } from '../../lib/types'

const STAGES: Stage[] = ['applied', 'test', 'interview', 'pool', 'placed', 'failed', 'withdrawn', 'expired']

export default function Cycle() {
  const { id } = useParams()
  const [cycle, setCycle] = useState<CycleT | null>(null)
  const [apps, setApps] = useState<Application[]>([])
  const [projects, setProjects] = useState<WebEvalProject[]>([])
  const [stageFilter, setStageFilter] = useState<Stage | 'all'>('all')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const [c, a] = await Promise.all([
      supabase.from('ip_cycles').select('*').eq('id', id).single(),
      supabase.from('ip_applications').select('*').eq('cycle_id', id).order('created_at'),
    ])
    setCycle(c.data as CycleT); setApps((a.data as Application[]) ?? [])
  }
  useEffect(() => { load(); listWebEvalProjects().then(setProjects).catch(e => setMsg(e.message)) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => apps.filter(a => stageFilter === 'all' || a.stage === stageFilter), [apps, stageFilter])
  const count = (s: Stage) => apps.filter(a => a.stage === s).length

  async function run(label: string, fn: () => Promise<string>) {
    setBusy(true); setMsg(null)
    try { setMsg(await fn()) } catch (e) { setMsg(`${label} failed: ${(e as Error).message}`) }
    setBusy(false); load()
  }
  async function patchCycle(p: Partial<CycleT>) {
    const { error } = await supabase.from('ip_cycles').update(p).eq('id', id)
    if (error) setMsg(error.message); else load()
  }
  async function setStage(ids: string[], stage: Stage, extra: Record<string, unknown> = {}) {
    if (!ids.length) return
    const { error } = await supabase.from('ip_applications').update({ stage, updated_at: new Date().toISOString(), ...extra }).in('id', ids)
    if (error) throw error
  }

  const actions = {
    toTest: () => run('Move to tests', async () => {
      const ids = apps.filter(a => a.stage === 'applied').map(a => a.id)
      await setStage(ids, 'test'); return `${ids.length} moved to the test stage.`
    }),
    push: () => run('Push to Web-Evaluator', async () => {
      const emails = apps.filter(a => a.stage === 'test').map(a => a.email)
      const { created, skipped } = await pushAssignments(cycle!)
      return `Sent tests to ${emails.length} students: ${created} new Web-Evaluator assignments (${fmtDateTime(cycle!.test_starts_at)} – ${fmtDateTime(cycle!.test_ends_at)})` +
        (skipped ? `; ${skipped} already existed and were left unchanged.` : '.')
    }),
    pull: () => run('Pull scores', async () => {
      const scores = await pullScores(cycle!)
      for (const s of scores) {
        const a = apps.find(x => x.email.toLowerCase() === s.email)!
        const p: Record<string, unknown> = {}
        if (s.webdev) { p.webdev_score = s.webdev.pct; if (s.webdev.dsaPct != null) p.webdev_dsa_score = s.webdev.dsaPct }
        if (s.agentic) { p.agentic_score = s.agentic.pct; if (s.agentic.dsaPct != null) p.agentic_dsa_score = s.agentic.dsaPct }
        const { error } = await supabase.from('ip_applications').update(p).eq('id', a.id)
        if (error) throw error
      }
      return `Pulled graded scores for ${scores.length} students. Fill any missing DSA % by hand.`
    }),
    decideTests: () => run('Apply test results', async () => {
      const t = apps.filter(a => a.stage === 'test')
      const pass = t.filter(a => testsResult(a) === true).map(a => a.id)
      const fail = t.filter(a => testsResult(a) === false).map(a => a.id)
      await setStage(pass, 'interview'); await setStage(fail, 'failed', { failed_at: isoDate(new Date()) })
      const pending = t.length - pass.length - fail.length
      return `${pass.length} to interviews, ${fail.length} not selected${pending ? `, ${pending} still missing scores` : ''}.`
    }),
    decideInterviews: () => run('Apply interview results', async () => {
      const t = apps.filter(a => a.stage === 'interview')
      const pass = t.filter(a => interviewResult(a.interview ?? {}) === true).map(a => a.id)
      const fail = t.filter(a => interviewResult(a.interview ?? {}) === false).map(a => a.id)
      await setStage(pass, 'pool', poolWindow()); await setStage(fail, 'failed', { failed_at: isoDate(new Date()) })
      const pending = t.length - pass.length - fail.length
      return `${pass.length} added to the talent pool, ${fail.length} not selected${pending ? `, ${pending} still missing scores` : ''}.`
    }),
  }

  if (!cycle) return <p className="text-vs-mute">Loading…</p>
  const pick = (v: string) => (v ? v : null)

  return (
    <div className="space-y-6">
      <section className="card space-y-4">
        <Link to="/admin/cycles" className="text-xs text-vs-mute">← All cycles</Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-lg font-semibold">{cycle.name}</h1>
          <span className="pill-info">{cycle.campus ?? 'No college'}</span>
          <select className="input max-w-[10rem]" value={cycle.status} onChange={e => patchCycle({ status: e.target.value as CycleStatus })}>
            {['open', 'testing', 'interviewing', 'closed'].map(s => <option key={s}>{s}</option>)}
          </select>
          <span className="text-xs text-vs-mute">Apply by {fmtDateTime(cycle.apply_until)} · Tests {fmtDateTime(cycle.test_starts_at)} – {fmtDateTime(cycle.test_ends_at)}</span>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div><label className="label">Web Dev test (Web-Evaluator project)</label>
            <select className="input" value={cycle.webdev_project_id ?? ''} onChange={e => patchCycle({ webdev_project_id: pick(e.target.value) })}>
              <option value="">— not linked —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.title} ({p.project_type})</option>)}
            </select></div>
          <div><label className="label">Agentic AI test (Web-Evaluator project)</label>
            <select className="input" value={cycle.agentic_project_id ?? ''} onChange={e => patchCycle({ agentic_project_id: pick(e.target.value) })}>
              <option value="">— not linked / run elsewhere —</option>{projects.map(p => <option key={p.id} value={p.id}>{p.title} ({p.project_type})</option>)}
            </select></div>
        </div>

        <ol className="grid md:grid-cols-5 gap-2 text-sm">
          <Step n={1} title="Close applications" hint={`${count('applied')} applied`}><button className="btn-sm" disabled={busy || !count('applied')} onClick={actions.toTest}>Move to tests</button></Step>
          <Step n={2} title="Send tests" hint={`${count('test')} at test stage`}><button className="btn-sm" disabled={busy || !count('test')} onClick={actions.push}>Push to Web-Evaluator</button></Step>
          <Step n={3} title="Collect scores" hint="after grading"><button className="btn-sm" disabled={busy || !count('test')} onClick={actions.pull}>Pull scores</button></Step>
          <Step n={4} title="Test results" hint={`pass = ${POLICY.passPct}% + DSA ${POLICY.passPct}%`}><button className="btn-sm" disabled={busy || !count('test')} onClick={actions.decideTests}>Apply</button></Step>
          <Step n={5} title="Interview results" hint={`${count('interview')} interviewing`}><button className="btn-sm" disabled={busy || !count('interview')} onClick={actions.decideInterviews}>Apply</button></Step>
        </ol>
        {msg && <p className="text-sm text-amber-200">{msg}</p>}
      </section>

      <section className="card space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Applicants ({apps.length})</h2>
          <select className="input max-w-[12rem] ml-auto" value={stageFilter} onChange={e => setStageFilter(e.target.value as Stage | 'all')}>
            <option value="all">All stages</option>{STAGES.map(s => <option key={s} value={s}>{STAGE_LABELS[s]} ({count(s)})</option>)}
          </select>
        </div>
        <div className="space-y-3">{shown.map(a => <ApplicantRow key={a.id} app={a} onSaved={load} />)}</div>
        {shown.length === 0 && <p className="text-sm text-vs-mute">No applicants here.</p>}
      </section>
    </div>
  )
}

function Step({ n, title, hint, children }: { n: number; title: string; hint: string; children: React.ReactNode }) {
  return (
    <li className="border border-vs-border rounded p-2 space-y-1">
      <div className="font-medium">{n}. {title}</div><div className="text-xs text-vs-mute">{hint}</div>{children}
    </li>
  )
}

const num = (s: string) => (s.trim() === '' ? null : Number(s))
const str = (v: number | null | undefined) => (v == null ? '' : String(v))

function ApplicantRow({ app, onSaved }: { app: Application; onSaved: () => void }) {
  const [a, setA] = useState(app)
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => setA(app), [app])

  const iv = (k: 'webdev' | 'agentic', p: keyof InterviewParts, v: string) =>
    setA({ ...a, interview: { ...a.interview, [k]: { ...(a.interview?.[k] ?? {}), [p]: num(v) } } })

  async function save() {
    setErr(null)
    const { error } = await supabase.from('ip_applications').update({
      stage: a.stage, webdev_score: a.webdev_score, webdev_dsa_score: a.webdev_dsa_score,
      agentic_score: a.agentic_score, agentic_dsa_score: a.agentic_dsa_score,
      interview: a.interview, notes: a.notes, updated_at: new Date().toISOString(),
      ...(a.stage === 'pool' && !a.pool_from ? poolWindow() : {}),
      ...(a.stage === 'failed' && !a.failed_at ? { failed_at: isoDate(new Date()) } : {}),
    }).eq('id', a.id)
    if (error) setErr(error.message); else onSaved()
  }
  async function openResume() {
    const { data, error } = await supabase.storage.from('ip-resumes').createSignedUrl(a.resume_url, 300)
    if (error) setErr(error.message); else window.open(data.signedUrl, '_blank')
  }

  const t = testsResult(a), i = interviewResult(a.interview ?? {})
  const scoreInput = (k: 'webdev_score' | 'webdev_dsa_score' | 'agentic_score' | 'agentic_dsa_score') =>
    <input className="input w-16" inputMode="decimal" value={str(a[k])} onChange={e => setA({ ...a, [k]: num(e.target.value) })} />
  const ivInput = (k: 'webdev' | 'agentic', p: keyof InterviewParts) =>
    <input className="input w-16" inputMode="decimal" value={str(a.interview?.[k]?.[p])} onChange={e => iv(k, p, e.target.value)} />

  return (
    <div className="border border-vs-border rounded p-3 text-sm space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button className="font-medium text-left" onClick={() => setOpen(!open)}>{open ? '▾' : '▸'} {a.email}</button>
        {a.exception_id && <span className="pill-info">exception</span>}
        <span className="pill-mute">{STAGE_LABELS[a.stage]}</span>
        {t !== null && <span className={t ? 'pill-ok' : 'pill-bad'}>tests {t ? 'pass' : 'fail'}</span>}
        {i !== null && <span className={i ? 'pill-ok' : 'pill-bad'}>interview {i ? 'pass' : 'fail'}</span>}
        {a.pool_until && <span className="text-xs text-vs-mute">pool until {a.pool_until}</span>}
      </div>
      {open && (
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap gap-3 text-xs">
            <button className="text-vs-accent" onClick={openResume} disabled={!a.resume_url}>Resume (PDF)</button>
            <a className="text-vs-accent" href={safeHref(a.webdev_project_repo)} target="_blank" rel="noreferrer">Web Dev repo</a>
            <a className="text-vs-accent" href={safeHref(a.webdev_project_live)} target="_blank" rel="noreferrer">Web Dev live</a>
            <a className="text-vs-accent" href={safeHref(a.agentic_project_repo)} target="_blank" rel="noreferrer">Agentic repo</a>
            <a className="text-vs-accent" href={safeHref(a.agentic_project_live)} target="_blank" rel="noreferrer">Agentic live</a>
          </div>
          <table className="text-xs">
            <thead><tr className="text-vs-mute"><th className="text-left pr-3"></th><th className="pr-2">Test %</th><th className="pr-2">DSA %</th><th className="pr-2">Project</th><th className="pr-2">Resume</th><th>Comm.</th></tr></thead>
            <tbody>
              <tr><td className="pr-3">Web Dev</td><td>{scoreInput('webdev_score')}</td><td>{scoreInput('webdev_dsa_score')}</td><td>{ivInput('webdev', 'project')}</td><td>{ivInput('webdev', 'resume')}</td><td>{ivInput('webdev', 'communication')}</td></tr>
              <tr><td className="pr-3">Agentic AI</td><td>{scoreInput('agentic_score')}</td><td>{scoreInput('agentic_dsa_score')}</td><td>{ivInput('agentic', 'project')}</td><td>{ivInput('agentic', 'resume')}</td><td>{ivInput('agentic', 'communication')}</td></tr>
            </tbody>
          </table>
          <div className="flex flex-wrap gap-2 items-center">
            <select className="input max-w-[11rem]" value={a.stage} onChange={e => setA({ ...a, stage: e.target.value as Stage })}>
              {STAGES.map(s => <option key={s} value={s}>{STAGE_LABELS[s]}</option>)}
            </select>
            <input className="input flex-1 min-w-[12rem]" placeholder="Notes" value={a.notes} onChange={e => setA({ ...a, notes: e.target.value })} />
            <button className="btn" onClick={save}>Save</button>
          </div>
          {err && <p className="text-rose-300 text-xs">{err}</p>}
        </div>
      )}
    </div>
  )
}
