import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { canEditPipelineIn } from '../../../lib/access'
import { contactsSearchText, contactText, leadContacts } from '../../../lib/contacts'
import { leadCollegeText, leadInView } from '../../../lib/leads'
import { leadSaveError } from '../../../lib/leadOverview'
import { todayIso, usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import { addDays, appendRemark, daysLate, dueOf, DUE_LABELS, isOpenLead, type Due } from '../../../lib/tasks'
import { LEAD_STAGE_LABELS, type HrLead, type LeadStage } from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { PageHeader, SchemaNotice, StatCard } from '../../../components/ui'

type View = 'all' | Exclude<Due, 'closed'>
const VIEWS: View[] = ['all', 'overdue', 'today', 'week', 'later', 'unscheduled']
const VIEW_LABEL = (v: View) => (v === 'all' ? 'All open' : DUE_LABELS[v])
const DUE_PILL: Record<Due, string> = { overdue: 'pill-bad', today: 'pill-warn', week: 'pill-info', later: 'pill-mute', unscheduled: 'pill-mute', closed: 'pill-mute' }

/**
 * Tasks: follow-up calls due on HR leads (from their "next follow-up" date).
 * Logging a call appends a dated line to the lead's remark (earlier text is
 * kept) and sets the stage and next follow-up. Nothing else is written.
 */
export default function Tasks() {
  const { staff, profile } = useAuth()
  const { campus, inView, allLabel } = useAdminCampus()
  const { d, error, newSchemaMissing, reload } = usePlacementData()
  const [params, setParams] = useSearchParams()
  const view: View = (VIEWS as string[]).includes(params.get('view') ?? '') ? (params.get('view') as View) : 'all'
  const [q, setQ] = useState('')
  const [coord, setCoord] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const today = todayIso()
  const canEdit = (l: HrLead) => canEditPipelineIn(staff, l.campus)

  const tasks = useMemo(() => (d?.leads ?? []).filter(l => leadInView(l, inView) && isOpenLead(l)), [d, inView])
  const count = (v: View) => (v === 'all' ? tasks.length : tasks.filter(l => dueOf(l, today) === v).length)
  const coordinators = useMemo(() => [...new Set(tasks.map(l => l.coordinator.trim()).filter(Boolean))].sort(), [tasks])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return tasks
      .filter(l => view === 'all' || dueOf(l, today) === view)
      .filter(l => !coord || l.coordinator.trim() === coord)
      .filter(l => !needle || [l.company, contactsSearchText(l), l.technology, l.coordinator].some(v => v.toLowerCase().includes(needle)))
      .sort((a, b) => (a.next_follow_up ?? '9999').localeCompare(b.next_follow_up ?? '9999') || a.company.localeCompare(b.company))
  }, [tasks, view, coord, q, today])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>
  if (newSchemaMissing) return <><PageHeader title="Tasks" icon="calendar" /><SchemaNotice /></>

  const openLead = open ? tasks.find(l => l.id === open) ?? null : null
  const setView = (v: View) => setParams(v === 'all' ? {} : { view: v }, { replace: true })
  const overdue = count('overdue')
  return (
    <div>
      <PageHeader title={view === 'overdue' ? 'Overdue tasks' : 'Tasks'} icon={view === 'overdue' ? 'alert' : 'calendar'}
        sub={`${campus || allLabel} · follow-up calls from HR call details`}>
        <Link to="/admin/hr-leads" className="btn-ghost inline-flex items-center gap-1.5"><Icon name="phone" />HR Call Details</Link>
      </PageHeader>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard icon="alert" tone={overdue ? 'bad' : 'ok'} label="Overdue" value={overdue} sub={overdue ? 'follow-up date has passed' : 'nothing late'} />
        <StatCard icon="phone" label="Due today" value={count('today')} />
        <StatCard icon="calendar" label="Next 7 days" value={count('week')} />
        <StatCard icon="edit" label="No follow-up date" value={count('unscheduled')} sub="open leads to schedule" />
      </div>

      <section className="card">
        <div className="flex flex-wrap gap-1.5 mb-4" role="tablist" aria-label="Due">
          {VIEWS.map(v => (
            <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)}
              className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${view === v
                ? 'bg-mirai-blue text-white border-mirai-blue' : 'border-vs-border hover:bg-vs-panel'}`}>
              {VIEW_LABEL(v)} <span className={`ml-1 text-xs ${view === v ? 'text-white/90' : v === 'overdue' && overdue ? 'text-rose-600 font-semibold' : 'text-vs-mute'}`}>{count(v)}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-3 mb-4 items-center">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-vs-mute" />
            <input className="input !pl-9" placeholder="Search company, HR, mobile…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <select className="input !w-auto" value={coord} onChange={e => setCoord(e.target.value)} aria-label="Coordinator">
            <option value="">Every coordinator</option>
            {coordinators.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-vs-mute py-8 text-center">
            {view === 'overdue' ? 'No overdue follow-ups.' : tasks.length ? 'No follow-ups here.' : 'No open HR leads.'}
          </p>
        ) : (
          <div className="overflow-auto">
            <table className="table min-w-[960px]">
              <thead><tr>
                <th>Due</th><th>Company</th><th>HR contact</th><th>Stage</th><th>Coordinator</th><th>Last remark</th>{!campus && <th>College</th>}<th />
              </tr></thead>
              <tbody>{rows.map(l => {
                const due = dueOf(l, today)
                const late = daysLate(l.next_follow_up, today)
                const last = l.remark.trim().split('\n').at(-1) ?? ''
                return (
                    <tr key={l.id} className="hover:bg-vs-panel/40">
                      <td className="whitespace-nowrap">
                        <span className={DUE_PILL[due]}>{due === 'overdue' ? `${late} day${late > 1 ? 's' : ''} late` : DUE_LABELS[due]}</span>
                        {l.next_follow_up && <div className="text-xs text-vs-mute mt-1">{fmtDate(l.next_follow_up)}</div>}
                      </td>
                      <td><Link to={`/admin/hr-leads/${l.id}`} className="font-medium hover:text-vs-accent">{l.company}</Link>
                        <div className="text-xs text-vs-mute">{l.technology || '—'}</div></td>
                      <td className="min-w-[12rem]"><ContactsCell l={l} /></td>
                      <td>{LEAD_STAGE_LABELS[l.lead_stage]}</td>
                      <td>{l.coordinator || <span className="text-vs-mute">—</span>}</td>
                      <td className="max-w-[18rem]"><div className="text-xs text-vs-mute line-clamp-2" title={l.remark}>{last || '—'}</div></td>
                      {!campus && <td className="whitespace-nowrap">{leadCollegeText(l)}</td>}
                      <td className="text-right whitespace-nowrap">
                        {canEdit(l)
                          ? <button className="btn-sm inline-flex items-center gap-1" onClick={() => setOpen(l.id)} aria-haspopup="dialog">
                              <Icon name="phone" className="w-3.5 h-3.5" />Log call</button>
                          : <Link to={`/admin/hr-leads/${l.id}`} className="btn-sm inline-flex items-center gap-1"><Icon name="eye" className="w-3.5 h-3.5" />View</Link>}
                      </td>
                    </tr>
                )
              })}</tbody>
            </table>
          </div>
        )}
      </section>
      {openLead && <LogCall lead={openLead} today={today} by={profile?.full_name || profile?.email || ''}
        onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload() }} />}
    </div>
  )
}

function LogCall({ lead, today, by, onClose, onDone }: { lead: HrLead; today: string; by: string; onClose: () => void; onDone: () => void }) {
  const [note, setNote] = useState('')
  const [stage, setStage] = useState<LeadStage>(lead.lead_stage === 'new' ? 'contacted' : lead.lead_stage)
  const [next, setNext] = useState(addDays(today, 3))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const closing = stage === 'closed' || stage === 'not_interested'

  async function save() {
    setBusy(true); setErr(null)
    // Read the remark again just before writing, so a note someone else added meanwhile is kept.
    const cur = await supabase.from('ip_hr_leads').select('remark').eq('id', lead.id).maybeSingle()
    if (cur.error || !cur.data) { setErr(cur.error?.message ?? 'Lead not found'); setBusy(false); return }
    const remark = note.trim() ? appendRemark((cur.data as { remark: string }).remark ?? '', { date: today, by, note }) : (cur.data as { remark: string }).remark
    const { error } = await supabase.from('ip_hr_leads').update({
      remark, lead_stage: stage, next_follow_up: closing ? null : next || null, updated_at: new Date().toISOString(),
    }).eq('id', lead.id)
    setBusy(false)
    if (error) setErr(leadSaveError(error.message)); else onDone()
  }

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !busy) onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [busy, onClose])

  const quick: Array<[string, number]> = [['Tomorrow', 1], ['+3 days', 3], ['+1 week', 7], ['+2 weeks', 14]]
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-slate-900/40" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose() }}>
    <div role="dialog" aria-modal="true" aria-labelledby={`log-${lead.id}`} className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
      <div className="flex items-start gap-3 mb-4">
        <div className="min-w-0">
          <h2 id={`log-${lead.id}`} className="font-semibold">Log call · {lead.company}</h2>
          {leadContacts(lead).length
            ? <ul className="text-xs text-vs-mute mt-0.5 space-y-0.5">{leadContacts(lead).map((c, i) => <li key={i}>{contactText(c)}</li>)}</ul>
            : <p className="text-xs text-vs-mute mt-0.5">No contact saved</p>}
        </div>
        <button className="ml-auto p-1.5 rounded-lg hover:bg-vs-panel" onClick={onClose} disabled={busy} aria-label="Close"><Icon name="close" className="w-4 h-4" /></button>
      </div>
      {lead.remark.trim() && (
        <div className="mb-4">
          <div className="label">Earlier remarks</div>
          <pre className="text-xs whitespace-pre-wrap font-[inherit] rounded-lg bg-vs-panel/60 p-3 max-h-32 overflow-y-auto">{lead.remark.trim()}</pre>
        </div>
      )}
    <div className="grid gap-4 md:grid-cols-[1fr_15rem]">
      <div>
        <label className="label" htmlFor={`note-${lead.id}`}>What happened on the call</label>
        <textarea id={`note-${lead.id}`} autoFocus className="input min-h-[7rem]" value={note} onChange={e => setNote(e.target.value)}
          placeholder="e.g. Spoke to HR, they will share the JD by Friday" />
        <p className="text-xs text-vs-mute mt-1">Added to the remark as “[{today}{by ? ` · ${by}` : ''}] …”; earlier remarks stay.</p>
      </div>
      <div className="flex flex-col gap-3">
        <div>
          <label className="label" htmlFor={`stage-${lead.id}`}>Stage</label>
          <select id={`stage-${lead.id}`} className="input" value={stage} onChange={e => setStage(e.target.value as LeadStage)}>
            {Object.entries(LEAD_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {!closing && (
          <div>
            <label className="label" htmlFor={`next-${lead.id}`}>Next follow-up</label>
            <input id={`next-${lead.id}`} type="date" className="input" min={today} value={next} onChange={e => setNext(e.target.value)} />
            <div className="flex flex-wrap gap-1 mt-1.5">
              {quick.map(([t, n]) => <button key={t} type="button" className="btn-sm" onClick={() => setNext(addDays(today, n))}>{t}</button>)}
              <button type="button" className="btn-sm" onClick={() => setNext('')}>No date</button>
            </div>
          </div>
        )}
        {err && <p className="text-sm text-rose-300">{err}</p>}
        <button className="btn" disabled={busy || (!note.trim() && stage === lead.lead_stage && (next || null) === lead.next_follow_up)} onClick={save}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
    </div>
    </div>
  )
}

function ContactsCell({ l }: { l: HrLead }) {
  const all = leadContacts(l)
  if (!all.length) return <span className="text-vs-mute">—</span>
  return (
    <ul className="space-y-1.5">{all.map((c, i) => (
      <li key={i}>{c.name || '—'}{c.designation && <span className="text-xs text-vs-mute"> · {c.designation}</span>}
        <div className="text-xs flex flex-wrap gap-x-2">
          {c.mobile && <a className="text-vs-accent hover:underline" href={`tel:${c.mobile.replace(/[^\d+]/g, '')}`}>{c.mobile}</a>}
          {c.email && <a className="text-vs-accent hover:underline break-all" href={`mailto:${c.email}`}>{c.email}</a>}
        </div></li>
    ))}</ul>
  )
}
