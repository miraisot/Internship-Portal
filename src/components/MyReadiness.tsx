import { FormEvent, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { friendlyDbError } from '../lib/audit'
import { fmtDate } from '../lib/useStudentData'
import {
  LINK_LABELS, OVERALL_LABELS, OVERALL_PILL, PASS_SCORE, READINESS_ITEMS, STATUS_LABELS, STATUS_PILL,
  emptyReadiness, overallOf, type LinkKey, type Readiness,
} from '../lib/readiness'

/** The student's own readiness checklist, and a form to post evidence links. */
export default function MyReadiness({ email, year }: { email: string; year: number | null }) {
  const [r, setR] = useState<Readiness | null>(null)
  const [links, setLinks] = useState<Record<LinkKey, string>>(() => pickLinks(emptyReadiness(email)))
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  async function load() {
    const { data } = await supabase.from('ip_readiness').select('*').eq('email', email.toLowerCase()).maybeSingle()
    setR((data as Readiness) ?? null)
    setLinks(pickLinks((data as Readiness) ?? emptyReadiness(email)))
  }
  useEffect(() => { load() }, [email])

  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setMsg(null)
    const { error } = await supabase.rpc('ip_readiness_submit', {
      p_resume_url: links.resume_url.trim(), p_webdev_live: links.webdev_live.trim(), p_agentic_live: links.agentic_live.trim(),
      p_github_url: links.github_url.trim(), p_linkedin_url: links.linkedin_url.trim(), p_analytics_url: links.analytics_url.trim(),
    })
    setBusy(false)
    if (error) return setMsg({ ok: false, text: friendlyDbError(error.message) })
    setMsg({ ok: true, text: 'Links saved. Your mentor will review them at the next gate.' }); load()
  }

  const overall = overallOf(r ?? undefined, year)
  return (
    <section className="card space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Placement readiness</h2>
        <span className={OVERALL_PILL[overall]}>{OVERALL_LABELS[overall]}</span>
        {r?.mentor_email && <span className="text-xs text-vs-mute">Mentor: {r.mentor_email}</span>}
      </div>
      <p className="text-sm text-vs-mute">You're ready when all six items pass. Your mentor updates these after each gate (days 5, 10 and 15).</p>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {READINESS_ITEMS.map(i => {
          const v = r?.[i.key] ?? 'not_started'
          return <div key={i.key} className="flex items-center justify-between rounded bg-vs-panel px-3 py-2 text-sm">
            <span>{i.label}</span><span className={STATUS_PILL[v]}>{STATUS_LABELS[v]}</span></div>
        })}
      </div>
      {(r?.resume_score != null || r?.product_score != null) && (
        <p className="text-sm">Latest gate scores: resume <b>{r?.resume_score ?? '—'}</b> / 20, product <b>{r?.product_score ?? '—'}</b> / 20
          <span className="text-vs-mute"> (pass mark {PASS_SCORE})</span></p>)}
      {r?.next_step && <p className="text-sm"><span className="text-vs-mute">Next step:</span> {r.next_step}{r.next_due && <span className="text-vs-mute"> · due {fmtDate(r.next_due)}</span>}</p>}

      <form onSubmit={submit} className="space-y-3 pt-2 border-t border-vs-border">
        <div className="text-sm font-medium">Your evidence links</div>
        <div className="grid sm:grid-cols-2 gap-3">
          {(Object.keys(LINK_LABELS) as LinkKey[]).map(k => (
            <div key={k}><label className="label">{LINK_LABELS[k]}</label>
              <input className="input" type="url" placeholder="https://" value={links[k]} onChange={e => setLinks({ ...links, [k]: e.target.value })} /></div>))}
        </div>
        <div className="flex items-center gap-3">
          <button className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save links'}</button>
          {msg && <span className={`text-sm ${msg.ok ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</span>}
        </div>
      </form>
    </section>
  )
}

function pickLinks(r: Readiness): Record<LinkKey, string> {
  return { resume_url: r.resume_url, webdev_live: r.webdev_live, agentic_live: r.agentic_live,
    github_url: r.github_url, linkedin_url: r.linkedin_url, analytics_url: r.analytics_url }
}
