import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { canEditPipelineIn } from '../../../lib/access'
import { contactsSearchText, contactText, leadContacts } from '../../../lib/contacts'
import { leadCollegeText, leadInView } from '../../../lib/leads'
import { lastLogs, logTitle } from '../../../lib/leadTimeline'
import { todayIso, usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import { daysLate, dueOf, DUE_LABELS, isOpenLead, type Due } from '../../../lib/tasks'
import { LEAD_STAGE_LABELS, type HrLead, type LeadLog } from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { PageHeader, SchemaNotice, StatCard } from '../../../components/ui'
import { LogForm } from '../hr/LogForm'

type View = 'all' | Exclude<Due, 'closed'>
const VIEWS: View[] = ['all', 'overdue', 'today', 'week', 'later', 'unscheduled']
const VIEW_LABEL = (v: View) => (v === 'all' ? 'All open' : DUE_LABELS[v])
const DUE_PILL: Record<Due, string> = { overdue: 'pill-bad', today: 'pill-warn', week: 'pill-info', later: 'pill-mute', unscheduled: 'pill-mute', closed: 'pill-mute' }

/**
 * Tasks: follow-up calls due on HR leads (from their "next follow-up" date).
 * Logging a call or message adds an entry to the lead's communication log and
 * sets the stage and next follow-up. Nothing else is written.
 */
export default function Tasks() {
  const { staff } = useAuth()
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
  const lastLog = useMemo(() => lastLogs(d?.logs ?? []), [d])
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
                <th>Due</th><th>Company</th><th>HR contact</th><th>Stage</th><th>Coordinator</th><th>Last communication</th>{!campus && <th>College</th>}<th />
              </tr></thead>
              <tbody>{rows.map(l => {
                const due = dueOf(l, today)
                const late = daysLate(l.next_follow_up, today)
                const g = lastLog.get(l.id)
                const last = g ? `${fmtDate(g.happened_at)} · ${logTitle(g)}${g.note ? ` · ${g.note}` : ''}` : l.remark.trim().split('\n').at(-1) ?? ''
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
                      <td className="max-w-[18rem]"><div className="text-xs text-vs-mute line-clamp-2" title={g ? last : l.remark}>{last || '—'}</div></td>
                      {!campus && <td className="whitespace-nowrap">{leadCollegeText(l)}</td>}
                      <td className="text-right whitespace-nowrap">
                        {canEdit(l)
                          ? <button className="btn-sm inline-flex items-center gap-1" onClick={() => setOpen(l.id)} aria-haspopup="dialog">
                              <Icon name="phone" className="w-3.5 h-3.5" />Log</button>
                          : <Link to={`/admin/hr-leads/${l.id}`} className="btn-sm inline-flex items-center gap-1"><Icon name="eye" className="w-3.5 h-3.5" />View</Link>}
                      </td>
                    </tr>
                )
              })}</tbody>
            </table>
          </div>
        )}
      </section>
      {openLead && <LogCall lead={openLead} last={lastLog.get(openLead.id)} today={today}
        onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload() }} />}
    </div>
  )
}

function LogCall({ lead, last, today, onClose, onDone }: { lead: HrLead; last: LeadLog | undefined; today: string; onClose: () => void; onDone: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [onClose])
  const earlier = last ? `${fmtDate(last.happened_at)} · ${logTitle(last)}${last.note ? `\n${last.note}` : ''}` : lead.remark.trim()
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4 bg-slate-900/40" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div role="dialog" aria-modal="true" aria-labelledby={`log-${lead.id}`} className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-start gap-3 mb-4">
          <div className="min-w-0">
            <h2 id={`log-${lead.id}`} className="font-semibold">Log communication · {lead.company}</h2>
            {leadContacts(lead).length
              ? <ul className="text-xs text-vs-mute mt-0.5 space-y-0.5">{leadContacts(lead).map((c, i) => <li key={i}>{contactText(c)}</li>)}</ul>
              : <p className="text-xs text-vs-mute mt-0.5">No contact saved</p>}
          </div>
          <button className="ml-auto p-1.5 rounded-lg hover:bg-vs-panel" onClick={onClose} aria-label="Close"><Icon name="close" className="w-4 h-4" /></button>
        </div>
        {earlier && (
          <div className="mb-4">
            <div className="flex"><span className="label">{last ? 'Last communication' : 'Remark'}</span>
              <Link to={`/admin/hr-leads/${lead.id}?tab=timeline`} className="ml-auto text-xs text-vs-accent hover:underline">Full timeline →</Link></div>
            <pre className="text-xs whitespace-pre-wrap font-[inherit] rounded-lg bg-vs-panel/60 p-3 max-h-32 overflow-y-auto">{earlier}</pre>
          </div>
        )}
        <LogForm lead={lead} today={today} autoFocus onSaved={onDone} />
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
