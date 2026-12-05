import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { canEditPipelineIn } from '../../../lib/access'
import { blankContact, contactsToColumns, leadContacts } from '../../../lib/contacts'
import { localIso, usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import {
  LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, TECHNOLOGIES,
  type Campus, type HrContact, type HrLead, type LeadSource, type LeadStage,
} from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { Field, PageHeader, SchemaNotice } from '../../../components/ui'
import { StagePill } from '../drives/shared'

const blank = () => ({
  campus: '' as Campus | '', company: '', contacts: [blankContact()] as HrContact[], address: '',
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
  const { d, error, newSchemaMissing } = usePlacementData()
  const [f, setF] = useState<Form>(() => ({ ...blank(), campus: fixedCampus ?? campus }))
  const [ready, setReady] = useState(!id)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const lead: HrLead | undefined = id ? d?.leads.find(l => l.id === id) : undefined

  useEffect(() => {
    if (!lead || ready) return
    setF({
      campus: lead.campus, company: lead.company, contacts: leadContacts(lead).length ? leadContacts(lead) : [blankContact()], address: lead.address,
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
  const set = (k: Exclude<keyof Form, 'contacts'>) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const setContact = (i: number, k: keyof HrContact) => (e: { target: { value: string } }) =>
    setF({ ...f, contacts: f.contacts.map((c, j) => (j === i ? { ...c, [k]: e.target.value } : c)) })
  const addContact = () => setF({ ...f, contacts: [...f.contacts, blankContact()] })
  const removeContact = (i: number) => setF({ ...f, contacts: f.contacts.length > 1 ? f.contacts.filter((_, j) => j !== i) : [blankContact()] })
  const coordinators = [...new Set([...d.leads.map(l => l.coordinator), ...d.positions.map(p => p.coordinator ?? ''), profile?.full_name ?? ''].filter(Boolean))].sort()
  const drives = lead ? d.positions.filter(p => p.hr_lead_id === lead.id) : []

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null)
    if (!f.campus) return setErr('Pick the college this lead is for.')
    const badMobile = f.contacts.find(c => c.mobile.trim() && !/^\+?[0-9][0-9\s-]{8,14}$/.test(c.mobile.trim()))
    if (badMobile) return setErr(`Mobile number of ${badMobile.name.trim() || 'a contact'} should be 10 digits (a +country code is fine).`)
    setBusy(true)
    const row = {
      campus: f.campus, company: f.company.trim(), ...contactsToColumns(f.contacts),
      address: f.address.trim(), lead_source: f.lead_source, technology: f.technology, coordinator: f.coordinator.trim(), lead_stage: f.lead_stage,
      lead_date: f.lead_date, next_follow_up: f.next_follow_up || null, remark: f.remark, updated_at: new Date().toISOString(),
    }
    const res = lead
      ? await supabase.from('ip_hr_leads').update(row).eq('id', lead.id)
      : await supabase.from('ip_hr_leads').insert({ ...row, created_by: profile?.id ?? null })
    setBusy(false)
    if (res.error) return setErr(res.error.message)
    nav('/admin/hr-leads')
  }

  return (
    <div>
      <PageHeader title={lead ? lead.company : 'New HR lead'} icon="phone" back="/admin/hr-leads"
        sub={lead ? `Added ${fmtDate(lead.created_at)} · last updated ${fmtDate(lead.updated_at)}` : 'Fields marked * are required'}>
        {lead && editable && <Link to={`/admin/drives/new?lead=${lead.id}`} className="btn-ghost inline-flex items-center gap-1.5"><Icon name="plus" />Create drive</Link>}
      </PageHeader>

      <form onSubmit={save} className="card space-y-6">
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
              <Field label="College" required>
                {fixedCampus ? <p className="input bg-vs-panel/60">{fixedCampus}</p> : (
                  <select className="input" value={f.campus} onChange={set('campus')} required>
                    <option value="" disabled>Select college</option>
                    {colleges.map(c => <option key={c} value={c}>{c}</option>)}</select>)}</Field>
              <div className="hidden lg:block" />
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

      {lead && (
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
