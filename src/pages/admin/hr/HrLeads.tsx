import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { canEditPipelineIn } from '../../../lib/access'
import { contactsSearchText, leadContacts } from '../../../lib/contacts'
import { leadCollegeText, leadInView } from '../../../lib/leads'
import { hasReached, leadSaveError, leadsWithDrive, MILESTONE_LABELS, NO_COORDINATOR } from '../../../lib/leadOverview'
import { lastLogs, logTitle } from '../../../lib/leadTimeline'
import { useUrlFilters } from '../../../lib/useUrlFilters'
import { todayIso, usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import { LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, WORK_MODE_LABELS, type HrLead, type LeadStage } from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { PageHeader, SchemaNotice, StatCard } from '../../../components/ui'

const STAGE_PILL: Record<LeadStage, string> = {
  new: 'pill-info', contacted: 'pill-mute', follow_up: 'pill-warn', interested: 'pill-ok',
  jd_received: 'pill-info', profile_screening: 'pill-warn', virtual_drive: 'pill-ok', campus_drive: 'pill-ok',
  drive_scheduled: 'pill-ok', not_interested: 'pill-bad', closed: 'pill-mute',
}
const OPEN = (l: HrLead) => l.lead_stage !== 'closed' && l.lead_stage !== 'not_interested'

/** HR call details: companies the placement team is in touch with, for the college in the top bar. */
export default function HrLeads() {
  const { staff, canEditPipeline } = useAuth()
  const { campus, inView, allLabel } = useAdminCampus()
  const { d, error, newSchemaMissing, reload } = usePlacementData()
  const [q, setQ] = useState('')
  const url = useUrlFilters()
  const stage = url.pick('stage', LEAD_STAGE_LABELS)
  const reached = url.pick('reached', MILESTONE_LABELS)
  const source = url.pick('source', LEAD_SOURCE_LABELS)
  const coordinator = url.text('coordinator')
  const dueOnly = url.text('due') === '1'
  const [err, setErr] = useState<string | null>(null)
  const today = todayIso()
  const canEdit = (l: HrLead) => canEditPipelineIn(staff, l.campus)

  const leads = useMemo(() => (d?.leads ?? []).filter(l => leadInView(l, inView)), [d, inView])
  const withDrive = useMemo(() => leadsWithDrive(d?.positions ?? []), [d])
  const coordinators = useMemo(() => [...new Set(leads.map(l => l.coordinator.trim()).filter(Boolean))].sort(), [leads])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return leads
      .filter(l => !stage || l.lead_stage === stage)
      .filter(l => !reached || hasReached(l, reached, withDrive))
      .filter(l => !coordinator || l.coordinator.trim() === (coordinator === NO_COORDINATOR ? '' : coordinator))
      .filter(l => !source || l.lead_source === source)
      .filter(l => !dueOnly || (OPEN(l) && !!l.next_follow_up && l.next_follow_up <= today))
      .filter(l => !needle || [l.company, contactsSearchText(l), l.technology, l.coordinator, l.address, l.other_college ?? ''].some(v => v.toLowerCase().includes(needle)))
  }, [leads, q, stage, reached, coordinator, withDrive, source, dueOnly, today])
  const last = useMemo(() => lastLogs(d?.logs ?? []), [d])
  const drivesOf = (id: string) => (d?.positions ?? []).filter(p => p.hr_lead_id === id).length

  async function setLeadStage(l: HrLead, s: LeadStage) {
    const { error } = await supabase.from('ip_hr_leads').update({ lead_stage: s, updated_at: new Date().toISOString() }).eq('id', l.id)
    if (error) setErr(leadSaveError(error.message)); else { setErr(null); reload() }
  }

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>
  if (newSchemaMissing) return <><PageHeader title="HR Call Details" icon="phone" /><SchemaNotice /></>

  const month = today.slice(0, 7)
  const due = leads.filter(l => OPEN(l) && l.next_follow_up && l.next_follow_up <= today)
  return (
    <div>
      <PageHeader title="HR Call Details" icon="phone" sub={`${campus || allLabel} · company leads and follow-ups`}>
        {canEditPipeline && <Link to="/admin/hr-leads/import" className="btn-ghost inline-flex items-center gap-1.5"><Icon name="table" />Import CSV / Excel</Link>}
        {canEditPipeline && <Link to="/admin/hr-leads/new" className="btn inline-flex items-center gap-1.5"><Icon name="plus" />New HR lead</Link>}
      </PageHeader>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard to="/admin/hr-leads" icon="phone" label="HR leads" value={leads.length} sub={`${leads.filter(l => l.lead_date.startsWith(month)).length} added this month`} />
        <StatCard to="/admin/hr-leads?reached=jd" icon="file" label="JD received or further" value={leads.filter(l => hasReached(l, 'jd', withDrive)).length} />
        <StatCard to="/admin/hr-leads?reached=drive" icon="briefcase" tone="ok" label="Reached a drive" value={leads.filter(l => hasReached(l, 'drive', withDrive)).length} />
        <StatCard to="/admin/hr-leads?due=1" icon="alert" tone={due.length ? 'bad' : 'ok'} label="Follow-ups due" value={due.length}
          sub={`${due.filter(l => l.next_follow_up! < today).length} overdue`} />
      </div>

      <section className="card">
        <div className="flex flex-wrap gap-3 mb-4 items-center">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-vs-mute" />
            <input className="input !pl-9" placeholder="Search company, HR, mobile, technology…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <select className="input !w-auto" value={stage} onChange={e => url.set('stage', e.target.value)} aria-label="Lead stage">
            <option value="">Every stage</option>
            {Object.entries(LEAD_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="input !w-auto" value={reached} onChange={e => url.set('reached', e.target.value)} aria-label="Progress">
            <option value="">Any progress</option>
            {Object.entries(MILESTONE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}{k === 'drive' ? '' : ' or further'}</option>)}
          </select>
          <select className="input !w-auto" value={coordinator} onChange={e => url.set('coordinator', e.target.value)} aria-label="Coordinator">
            <option value="">Every coordinator</option>
            {[...new Set([...coordinators, ...(coordinator && coordinator !== NO_COORDINATOR ? [coordinator] : [])])].map(c => <option key={c} value={c}>{c}</option>)}
            <option value={NO_COORDINATOR}>Not assigned</option>
          </select>
          <select className="input !w-auto" value={source} onChange={e => url.set('source', e.target.value)} aria-label="Lead source">
            <option value="">Every source</option>
            {Object.entries(LEAD_SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={dueOnly} onChange={e => url.set('due', e.target.checked ? '1' : '')} />Follow-ups due</label>
        </div>
        {err && <p className="text-sm text-rose-300 mb-3">{err}</p>}

        {rows.length === 0 ? (
          <p className="text-sm text-vs-mute py-6 text-center">{leads.length ? 'No leads match these filters.' : 'No HR leads yet.'}</p>
        ) : (
          <div className="overflow-auto">
            <table className="table min-w-[1250px]">
              <thead><tr>
                <th>Company</th><th>HR / contact</th><th>Source</th><th>Technology</th><th>Coordinator</th>
                <th>Stage</th><th>Lead date</th><th>Last contact</th><th>Next follow-up</th>{!campus && <th>College</th>}<th>Mode</th><th />
              </tr></thead>
              <tbody>{rows.map(l => {
                const overdue = OPEN(l) && l.next_follow_up && l.next_follow_up < today
                const dueToday = OPEN(l) && l.next_follow_up === today
                const n = drivesOf(l.id)
                return (
                  <tr key={l.id} className="hover:bg-vs-panel/40">
                    <td>
                      <Link to={`/admin/hr-leads/${l.id}`} className="font-medium hover:text-vs-accent">{l.company}</Link>
                      <div className="text-xs text-vs-mute max-w-[16rem] truncate" title={l.address}>{l.address || '—'}</div>
                    </td>
                    <td className="min-w-[12rem]"><ContactsCell l={l} /></td>
                    <td>{LEAD_SOURCE_LABELS[l.lead_source]}</td>
                    <td>{l.technology || <span className="text-vs-mute">—</span>}</td>
                    <td>{l.coordinator || <span className="text-vs-mute">—</span>}</td>
                    <td>{canEdit(l)
                      ? <select className="input !py-1 !w-40 text-xs" value={l.lead_stage} onChange={e => setLeadStage(l, e.target.value as LeadStage)} aria-label={`Stage of ${l.company}`}>
                          {Object.entries(LEAD_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                      : <span className={STAGE_PILL[l.lead_stage]}>{LEAD_STAGE_LABELS[l.lead_stage]}</span>}</td>
                    <td className="whitespace-nowrap">{fmtDate(l.lead_date)}</td>
                    <td className="whitespace-nowrap">{last.get(l.id)
                      ? <Link to={`/admin/hr-leads/${l.id}?tab=timeline`} className="hover:text-vs-accent" title={last.get(l.id)!.note}>{fmtDate(last.get(l.id)!.happened_at)}<div className="text-xs text-vs-mute max-w-[10rem] truncate">{logTitle(last.get(l.id)!)}</div></Link>
                      : <span className="text-vs-mute">—</span>}</td>
                    <td className="whitespace-nowrap">{l.next_follow_up
                      ? <span className={overdue ? 'pill-bad' : dueToday ? 'pill-warn' : ''}>{overdue ? 'Overdue · ' : dueToday ? 'Today · ' : ''}{fmtDate(l.next_follow_up)}</span>
                      : <span className="text-vs-mute">—</span>}</td>
                    {!campus && <td className="whitespace-nowrap">{leadCollegeText(l)}</td>}
                    <td>{l.work_mode ? WORK_MODE_LABELS[l.work_mode] : <span className="text-vs-mute">—</span>}</td>
                    <td className="whitespace-nowrap text-right">
                      {n > 0 && <span className="text-xs text-vs-mute mr-2">{n} drive{n > 1 ? 's' : ''}</span>}
                      <Link to={`/admin/hr-leads/${l.id}`} className="btn-sm inline-flex items-center gap-1"><Icon name={canEdit(l) ? 'edit' : 'eye'} className="w-3.5 h-3.5" />{canEdit(l) ? 'Edit' : 'View'}</Link>
                      <Link to={`/admin/hr-leads/${l.id}?tab=timeline`} className="btn-sm inline-flex items-center gap-1 ml-1.5"><Icon name="phone" className="w-3.5 h-3.5" />{canEdit(l) ? 'Log' : 'Timeline'}</Link>
                      {canEdit(l) && <Link to={`/admin/drives/new?lead=${l.id}`} className="btn-sm inline-flex items-center gap-1 ml-1.5"><Icon name="plus" className="w-3.5 h-3.5" />Drive</Link>}
                    </td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        )}
      </section>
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
