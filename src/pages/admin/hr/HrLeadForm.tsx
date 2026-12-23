import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { canEditPipelineIn } from '../../../lib/access'
import { blankContact, contactsToColumns, leadContacts } from '../../../lib/contacts'
import { collegesToColumns, leadColleges } from '../../../lib/leads'
import { leadSaveError } from '../../../lib/leadOverview'
import { localIso, usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import {
  CAMPUSES, LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, TECHNOLOGIES, WORK_MODE_LABELS,
  type Campus, type HrContact, type HrLead, type LeadSource, type LeadStage, type WorkMode,
} from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { Field, PageHeader, SchemaNotice } from '../../../components/ui'
import { StagePill } from '../drives/shared'
import { LeadTimeline } from './LeadTimeline'

const blank = () => ({
  campuses: [] as Campus[], others: false, other_college: '', work_mode: '' as WorkMode | '', company: '', contacts: [blankContact()] as HrContact[], address: '',
  lead_source: '' as LeadSource | '', technology: '', coordinator: '', lead_stage: 'new' as LeadStage,
  lead_date: localIso(), next_follow_up: '', remark: '',
})
type Form = ReturnType<typeof blank>

/** New HR lead (/admin/hr-leads/new) or one lead (/admin/hr-leads/:id): editable by special / approved admins. */
export default function HrLeadForm() {
  const { id } = useParams()
  const nav = useNavigate()
  const { staff, profile, canEditPipeline } = useAuth()
  const { campus, fixed: fixedCampus, colleges } = useAdminCampus()
  const { d, error, newSchemaMissing, reload } = usePlacementData()
  const [params, setParams] = useSearchParams()
  const onTimeline = !!id && params.get('tab') === 'timeline'
  const [f, setF] = useState<Form>(() => ({ ...blank(), campuses: fixedCampus ? [fixedCampus] : campus ? [campus] : [] }))
  const [ready, setReady] = useState(!id)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const lead: HrLead | undefined = id ? d?.leads.find(l => l.id === id) : undefined

  useEffect(() => {
    if (!lead || ready) return
    setF({
      campuses: leadColleges(lead), others: !!lead.other_college, other_college: lead.other_college ?? '', work_mode: lead.work_mode ?? '', company: lead.company, contacts: leadContacts(lead).length ? leadContacts(lead) : [blankContact()], address: lead.address,
      lead_source: lead.lead_source, technology: lead.technology, coordinator: lead.coordinator, lead_stage: lead.lead_stage,
      lead_date: lead.lead_date, next_follow_up: lead.next_follow_up ?? '', remark: lead.remark,
    })
    setReady(true)
  }, [lead, ready])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>
  if (newSchemaMissing) return <><PageHeader title="HR Call Details" back="/admin/hr-leads" /><SchemaNotice /></>
  if (id && !lead) return <p className="text-vs-mute">Lead not found. <Link to="/admin/hr-leads" className="text-vs-accent">Back to HR call details</Link></p>
  if (!id && !canEditPipeline) return <p className="text-vs-mute">Only special and approved admins can add HR leads. <Link to="/admin/hr-leads" className="text-vs-accent">Back</Link></p>

  const editable = lead ? canEditPipelineIn(staff, lead.campus) : canEditPipeline
  const set = (k: Exclude<keyof Form, 'contacts' | 'campuses' | 'others'>) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const setContact = (i: number, k: keyof HrContact) => (e: { target: { value: string } }) =>
    setF({ ...f, contacts: f.contacts.map((c, j) => (j === i ? { ...c, [k]: e.target.value } : c)) })
  const addContact = () => setF({ ...f, contacts: [...f.contacts, blankContact()] })
  const removeContact = (i: number) => setF({ ...f, contacts: f.contacts.length > 1 ? f.contacts.filter((_, j) => j !== i) : [blankContact()] })
  const coordinators = [...new Set([...d.leads.map(l => l.coordinator), ...d.positions.map(p => p.coordinator ?? ''), profile?.full_name ?? ''].filter(Boolean))].sort()
  // Colleges already on the lead stay visible even when this admin doesn't manage them
  const shownColleges = CAMPUSES.filter(c => colleges.includes(c) || f.campuses.includes(c))
  const mainCollege = editable ? collegesToColumns(f.campuses, null, colleges).campus : lead?.campus ?? null
  const drives = lead ? d.positions.filter(p => p.hr_lead_id === lead.id) : []
  const logs = lead ? d.logs.filter(l => l.lead_id === lead.id) : []

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null)
    if (f.campuses.length === 0 && !f.others) return setErr('Tick at least one college this lead is for.')
    if (f.others && !f.other_college.trim()) return setErr('Type the name of the other college, or untick Others.')
    const { other_college, ...cols } = collegesToColumns(f.campuses, f.others ? f.other_college : null, colleges)
    if (!staff.super && !cols.campus) return setErr('Tick at least one of your own colleges, so you can still open this lead.')
    const badMobile = f.contacts.find(c => c.mobile.trim() && !/^\+?[0-9][0-9\s-]{8,14}$/.test(c.mobile.trim()))
    if (badMobile) return setErr(`Mobile number of ${badMobile.name.trim() || 'a contact'} should be 10 digits (a +country code is fine).`)
    const { hr_designation, ...contactCols } = contactsToColumns(f.contacts)
    setBusy(true)
    const row = {
      ...cols,
      // Only sent when used, so other leads still save if the database update is not in yet
      ...(other_college || lead?.other_college ? { other_college } : {}),
      ...(hr_designation || lead?.hr_designation ? { hr_designation } : {}),
      work_mode: f.work_mode, company: f.company.trim(), ...contactCols,
      address: f.address.trim(), lead_source: f.lead_source, technology: f.technology, coordinator: f.coordinator.trim(), lead_stage: f.lead_stage,
      lead_date: f.lead_date, next_follow_up: f.next_follow_up || null, remark: f.remark, updated_at: new Date().toISOString(),
    }
    const res = lead
      ? await supabase.from('ip_hr_leads').update(row).eq('id', lead.id)
      : await supabase.from('ip_hr_leads').insert({ ...row, created_by: profile?.id ?? null })
    setBusy(false)
    if (res.error) return setErr(leadSaveError(res.error.message))
    nav('/admin/hr-leads')
  }

  return (
    <div>
      <PageHeader title={lead ? lead.company : 'New HR lead'} icon="phone" back="/admin/hr-leads"
        sub={lead ? `Added ${fmtDate(lead.created_at)} · last updated ${fmtDate(lead.updated_at)}` : 'Fields marked * are required'}>
        {lead && editable && <Link to={`/admin/drives/new?lead=${lead.id}`} className="btn-ghost inline-flex items-center gap-1.5"><Icon name="plus" />Create drive</Link>}
      </PageHeader>

      {lead && (
        <div className="flex flex-wrap gap-1 border-b border-vs-border mb-5">
          {([[false, 'Lead details'], [true, `Communication and timeline${logs.length ? ` (${logs.length})` : ''}`]] as [boolean, string][]).map(([t, label]) => (
            <button key={label} type="button" aria-pressed={onTimeline === t} onClick={() => setParams(t ? { tab: 'timeline' } : {}, { replace: true })}
              className={`px-3 py-2 text-sm -mb-px border-b-2 ${onTimeline === t ? 'border-vs-accent text-vs-text font-medium' : 'border-transparent text-vs-mute hover:text-vs-text'}`}>{label}</button>
          ))}
        </div>
      )}
      {/* The form below keeps its unsaved edits, but takes the stage and date just saved with a log entry */}
      {lead && onTimeline && <LeadTimeline lead={lead} logs={logs} drives={drives} editable={editable} reload={reload}
        onSaved={(stage, next) => setF(x => ({ ...x, lead_stage: stage, next_follow_up: next ?? '' }))} />}

      <form onSubmit={save} className={`card space-y-6 ${onTimeline ? 'hidden' : ''}`}>
        <fieldset disabled={!editable} className="space-y-6">
          <div>
            <h2 className="section-title mb-4"><Icon name="building" />Company Information</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="Company name" required><input className="input" placeholder="Enter company name" value={f.company} onChange={set('company')} required /></Field>
              <Field label="Company address / location" className="sm:col-span-2 lg:col-span-3">
                <textarea className="input h-20" placeholder="City, area or complete company address" value={f.address} onChange={set('address')} /></Field>
            </div>
          </div>

          <div className="border-t border-vs-border pt-6">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 mb-4">
              <h2 className="section-title whitespace-nowrap"><Icon name="users" />Contact persons</h2>
              <span className="text-xs text-vs-mute">The first one is the main contact</span>
              {editable && <button type="button" className="btn-ghost ml-auto inline-flex items-center gap-1.5 whitespace-nowrap" onClick={addContact}><Icon name="plus" />Add contact</button>}
            </div>
            <div className="space-y-3">
              {f.contacts.map((c, i) => (
                <div key={i} className="grid sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_1fr_auto] gap-x-5 gap-y-3 items-end rounded-xl border border-vs-border p-3">
                  <Field label={i === 0 ? 'HR / contact person (main)' : `Contact ${i + 1}`}><input className="input" placeholder="Name" value={c.name} onChange={setContact(i, 'name')} /></Field>
                  <Field label="Designation"><input className="input" placeholder="e.g. HR Manager" value={c.designation} onChange={setContact(i, 'designation')} /></Field>
                  <Field label="Mobile number"><input className="input" type="tel" inputMode="tel" placeholder="10 digit mobile number" value={c.mobile} onChange={setContact(i, 'mobile')} /></Field>
                  <Field label="Email address"><input className="input" type="email" placeholder="Email address" value={c.email} onChange={setContact(i, 'email')} /></Field>
                  {editable && <button type="button" className="btn-ghost text-rose-500 h-10" aria-label={`Remove contact ${i + 1}`} title="Remove contact"
                    onClick={() => removeContact(i)} disabled={f.contacts.length === 1 && !c.name && !c.mobile && !c.email && !c.designation}>Remove</button>}
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-vs-border pt-6">
            <h2 className="section-title mb-4"><Icon name="idcard" />Lead Management</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
              <Field label="Lead source" required>
                <select className="input" value={f.lead_source} onChange={set('lead_source')} required>
                  <option value="" disabled>Select lead source</option>
                  {Object.entries(LEAD_SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Technology / domain">
                <select className="input" value={f.technology} onChange={set('technology')}>
                  <option value="">Select technology</option>
                  {[...TECHNOLOGIES, ...(f.technology && !(TECHNOLOGIES as readonly string[]).includes(f.technology) ? [f.technology] : [])].map(t => <option key={t}>{t}</option>)}</select></Field>
              <Field label="Placement coordinator">
                <input className="input" list="lead-coordinators" placeholder="Coordinator name" value={f.coordinator} onChange={set('coordinator')} />
                <datalist id="lead-coordinators">{coordinators.map(c => <option key={c} value={c} />)}</datalist></Field>
              <Field label="Lead stage" required>
                <select className="input" value={f.lead_stage} onChange={set('lead_stage')} required>
                  {Object.entries(LEAD_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>

              <Field label="Lead date" required><input className="input" type="date" value={f.lead_date} onChange={set('lead_date')} required /></Field>
              <Field label="Next follow-up" hint="Shows on the dashboard when due"><input className="input" type="date" value={f.next_follow_up} onChange={set('next_follow_up')} /></Field>
              {/* Not a <Field>: that is a <label>, and a click on its text would tick the first box */}
              <div role="group" aria-labelledby="lead-colleges">
                <span id="lead-colleges" className="label req">College</span>
                <div className="input !h-auto flex flex-wrap gap-x-4 gap-y-1.5">
                  {shownColleges.map(c => (
                    <label key={c} className="flex gap-2 items-center text-sm" title={colleges.includes(c) ? undefined : 'Only admins of this college can change this'}>
                      <input type="checkbox" checked={f.campuses.includes(c)} disabled={!colleges.includes(c) || c === fixedCampus}
                        onChange={e => setF({ ...f, campuses: e.target.checked ? [...f.campuses, c] : f.campuses.filter(x => x !== c) })} />{c}
                    </label>))}
                  <label className="flex gap-2 items-center text-sm">
                    <input type="checkbox" checked={f.others} onChange={e => setF({ ...f, others: e.target.checked })} />Others
                  </label>
                </div>
                {f.others && <input className="input mt-2" placeholder="Other college name" aria-label="Other college name" maxLength={120}
                  value={f.other_college} onChange={set('other_college')} required />}
                <span className="block text-[11px] text-vs-mute mt-1">{mainCollege
                  ? f.campuses.length > 1 ? `Main college: ${mainCollege} (its admins can edit this lead)` : 'Tick every college this lead is for'
                  : f.others ? 'Only special admins will see this lead' : 'Tick every college this lead is for'}</span>
              </div>
              <Field label="Mode">
                <select className="input" value={f.work_mode} onChange={set('work_mode')}>
                  <option value="">Select mode</option>
                  {Object.entries(WORK_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label={lead ? 'Remark' : 'Initial remark'} className="sm:col-span-2 lg:col-span-4">
                <textarea className="input h-24" placeholder="Write initial discussion or any important information…" value={f.remark} onChange={set('remark')} /></Field>
            </div>
          </div>
        </fieldset>

        {err && <p className="text-sm text-rose-300">{err}</p>}
        <div className="flex gap-3 border-t border-vs-border pt-5">
          <Link to="/admin/hr-leads" className="btn-ghost">{editable ? 'Cancel' : 'Back'}</Link>
          {editable && <button className="btn inline-flex items-center gap-1.5 min-w-[10rem] justify-center" disabled={busy}>
            {busy ? 'Saving…' : lead ? 'Save changes' : 'Create HR lead'}</button>}
        </div>
      </form>

      {lead && !onTimeline && (
        <section className="card mt-5">
          <h2 className="font-semibold mb-3">Drives from this lead ({drives.length})</h2>
          {drives.length === 0 ? <p className="text-sm text-vs-mute">No drives yet.</p> : (
            <ul className="divide-y divide-vs-border">
              {drives.map(p => (
                <li key={p.id}><Link to={`/admin/drives/${p.id}`} className="flex items-center gap-3 py-2.5 hover:text-vs-accent">
                  <span className="text-sm font-medium">{p.role}</span>
                  <span className="text-xs text-vs-mute">{p.interview_date ? fmtDate(p.interview_date) : 'No interview date'}</span>
                  <span className="ml-auto"><StagePill stage={p.drive_stage} /></span>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  )
}
