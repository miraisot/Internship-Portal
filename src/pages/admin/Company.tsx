import { FormEvent, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDate, fmtDateTime } from '../../lib/useStudentData'
import { useAuth } from '../../lib/auth'
import ChoiceField from '../../components/ChoiceField'
import { describe, friendlyDbError, rowName, AREA_LABELS, type AuditRow } from '../../lib/audit'
import {
  CAMPUSES, type ActivityKind, type Campus, type Company, type CompanyActivity, type CompanyContact,
  type Position, type PositionApplication, type Warmth,
} from '../../lib/types'
import {
  COMPANY_STAGES, COMPANY_STAGE_LABELS, COMPANY_STAGE_PILL, INDUSTRIES, LOCATIONS, defaultFollowUp, localIso,
  withExisting, type CompanyStage,
} from '../../lib/crm'

const KINDS: ActivityKind[] = ['call', 'email', 'meeting', 'linkedin', 'note', 'feedback']
const KIND_LABELS: Record<ActivityKind, string> = { call: 'Call', email: 'Email', meeting: 'Meeting', linkedin: 'LinkedIn', note: 'Note', feedback: 'Feedback' }
const WARMTH_PILL: Record<Warmth, string> = { warm: 'pill-ok', cold: 'pill-bad', unknown: 'pill-mute' }
const blankContact = { name: '', title: '', email: '', phone: '', linkedin: '', warmth: 'unknown' as Warmth }
const blankLog = { contact_id: '', kind: 'call' as ActivityKind, outcome: '' as CompanyStage | '', follow_up_on: '', rating: '', note: '' }
const blankJd = { role: '', location: '', stipend: '', apply_by: '', description: '' }

export default function AdminCompany() {
  const { id } = useParams()
  const nav = useNavigate()
  const { staff, profile } = useAuth()
  const fixedCampus = staff.super ? null : staff.admin_campus
  const [company, setCompany] = useState<Company | null>(null)
  const [edit, setEdit] = useState<Company | null>(null)
  const [contacts, setContacts] = useState<CompanyContact[]>([])
  const [acts, setActs] = useState<CompanyActivity[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [apps, setApps] = useState<PositionApplication[]>([])
  const [contact, setContact] = useState(blankContact)
  const [log, setLog] = useState(blankLog)
  const [jd, setJd] = useState(blankJd)
  const [jdCampuses, setJdCampuses] = useState<Campus[]>(fixedCampus ? [fixedCampus] : [])
  const [err, setErr] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [history, setHistory] = useState<AuditRow[]>([])
  const [showHistory, setShowHistory] = useState(false)

  async function load() {
    const [c, k, a, p] = await Promise.all([
      supabase.from('ip_companies').select('*').eq('id', id!).maybeSingle(),
      supabase.from('ip_company_contacts').select('*').eq('company_id', id!).order('created_at'),
      supabase.from('ip_company_activities').select('*').eq('company_id', id!).order('created_at', { ascending: false }),
      supabase.from('ip_positions').select('*').eq('company_id', id!).order('created_at', { ascending: false }),
    ])
    if (c.error) setErr(c.error.message)
    setCompany(c.data as Company | null); setEdit(c.data as Company | null)
    if (staff.super || staff.coordinator) {
      const h = await supabase.from('ip_audit_log').select('*').or(`row_id.eq.${id},ref_id.eq.${id}`).order('at', { ascending: false }).limit(200)
      setHistory((h.data as AuditRow[]) ?? [])
    }
    setContacts((k.data as CompanyContact[]) ?? [])
    setActs((a.data as CompanyActivity[]) ?? [])
    const ps = (p.data as Position[]) ?? []
    setPositions(ps)
    if (ps.length) {
      const r = await supabase.from('ip_position_applications').select('*').in('position_id', ps.map(x => x.id))
      setApps((r.data as PositionApplication[]) ?? [])
    } else setApps([])
  }
  useEffect(() => { load() }, [id])

  if (!company || !edit) return <p className="text-vs-mute">{err ?? 'Loading…'}</p>

  async function saveDetails(e: FormEvent) {
    e.preventDefault(); setErr(null); setSaved(false)
    const { name, website, industry, location, owner_email, notes, stage, next_follow_up } = edit!
    const { error } = await supabase.from('ip_companies').update({
      name: name.trim(), website, industry, location, owner_email: owner_email.trim().toLowerCase(), notes, stage,
      next_follow_up: next_follow_up || null, updated_at: new Date().toISOString(),
    }).eq('id', company!.id)
    if (error) return setErr(friendlyDbError(error.message))
    setSaved(true); load()
  }

  async function addContact(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_company_contacts').insert({ ...contact, company_id: company!.id })
    if (error) return setErr(friendlyDbError(error.message))
    setContact(blankContact); load()
  }
  async function setWarmth(k: CompanyContact, warmth: Warmth) {
    const { error } = await supabase.from('ip_company_contacts').update({ warmth }).eq('id', k.id)
    if (error) setErr(friendlyDbError(error.message)); load()
  }
  async function removeContact(k: CompanyContact) {
    if (!confirm(`Remove ${k.name}? Their past calls stay in the activity log, and a copy is kept in the change log.`)) return
    const { error } = await supabase.from('ip_company_contacts').delete().eq('id', k.id)
    if (error) setErr(friendlyDbError(error.message)); load()
  }

  function pickOutcome(outcome: CompanyStage | '') {
    // Pre-fill the follow-up with the default for that outcome; the user can change or clear it.
    setLog({ ...log, outcome, follow_up_on: outcome ? defaultFollowUp(outcome, new Date()) ?? '' : log.follow_up_on })
  }
  async function addLog(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_company_activities').insert({
      company_id: company!.id,
      contact_id: log.contact_id || null,
      kind: log.kind,
      outcome: log.outcome || null,
      follow_up_on: log.follow_up_on || null,
      rating: log.kind === 'feedback' && log.rating ? Number(log.rating) : null,
      note: log.note,
    })
    if (error) return setErr(friendlyDbError(error.message))
    setLog(blankLog); load()
  }
  async function removeLog(a: CompanyActivity) {
    if (!confirm('Delete this log entry? The company stage stays as it is.')) return
    const { error } = await supabase.from('ip_company_activities').delete().eq('id', a.id)
    if (error) setErr(friendlyDbError(error.message)); load()
  }

  async function addJd(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_positions').insert({
      ...jd, apply_by: jd.apply_by || null, company: company!.name, company_id: company!.id,
      campuses: fixedCampus ? [fixedCampus] : jdCampuses,
    })
    if (error) return setErr(friendlyDbError(error.message))
    setJd(blankJd)
    // A JD in hand moves an early-stage company forward.
    if (['new', 'no_response', 'call_back', 'not_hiring', 'hiring'].includes(company!.stage)) {
      await supabase.from('ip_company_activities').insert({
        company_id: company!.id, kind: 'note', outcome: 'jd_received', note: `JD added: ${jd.role}`,
        follow_up_on: defaultFollowUp('jd_received', new Date()),
      })
    }
    load()
  }

  async function removeCompany() {
    if (!confirm(`Delete ${company!.name} with all its contacts and calls? Positions stay, unlinked. A full copy is kept in the change log.`)) return
    const { error } = await supabase.from('ip_companies').delete().eq('id', company!.id)
    if (error) return setErr(friendlyDbError(error.message))
    nav('/admin/companies')
  }

  const contactName = (cid: string | null) => contacts.find(k => k.id === cid)?.name
  const feedback = acts.filter(a => a.kind === 'feedback' && a.rating)
  const avg = feedback.length ? feedback.reduce((s, a) => s + (a.rating ?? 0), 0) / feedback.length : null
  const hired = apps.filter(a => a.status === 'accepted').length
  const E = (k: keyof Company) => (e: { target: { value: string } }) => setEdit({ ...edit, [k]: e.target.value })

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        <Link to="/admin/companies" className="text-sm text-vs-mute underline">← Companies</Link>
        <h1 className="text-xl font-semibold w-full sm:w-auto sm:ml-2">{company.name}</h1>
        <span className={COMPANY_STAGE_PILL[company.stage]}>{COMPANY_STAGE_LABELS[company.stage]}</span>
        {company.next_follow_up && <span className="pill-info">Follow up {fmtDate(company.next_follow_up)}</span>}
        <span className="text-xs text-vs-mute ml-auto">
          {positions.length} JD{positions.length === 1 ? '' : 's'} · {apps.length} applicants · {hired} hired
          {avg != null && ` · feedback ${avg.toFixed(1)}/5 (${feedback.length})`}
        </span>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}

      {/* Log an interaction: the main daily action */}
      <form onSubmit={addLog} className="card grid sm:grid-cols-4 gap-3">
        <h2 className="font-semibold sm:col-span-4">Log an interaction</h2>
        <div><label className="label">With</label>
          <select className="input" value={log.contact_id} onChange={e => setLog({ ...log, contact_id: e.target.value })}>
            <option value="">— company —</option>
            {contacts.map(k => <option key={k.id} value={k.id}>{k.name}{k.title ? ` (${k.title})` : ''}</option>)}
          </select></div>
        <div><label className="label">Type</label>
          <select className="input" value={log.kind} onChange={e => setLog({ ...log, kind: e.target.value as ActivityKind })}>
            {KINDS.map(k => <option key={k} value={k}>{KIND_LABELS[k]}</option>)}
          </select></div>
        <div><label className="label">Outcome</label>
          <select className="input" value={log.outcome} onChange={e => pickOutcome(e.target.value as CompanyStage | '')}>
            <option value="">— stage unchanged —</option>
            {COMPANY_STAGES.map(s => <option key={s} value={s}>{COMPANY_STAGE_LABELS[s]}</option>)}
          </select></div>
        <div><label className="label">Next follow-up</label>
          <input className="input" type="date" min={localIso(new Date())} value={log.follow_up_on} onChange={e => setLog({ ...log, follow_up_on: e.target.value })} /></div>
        {log.kind === 'feedback' && (
          <div><label className="label">Rating (1–5)</label>
            <select className="input" value={log.rating} onChange={e => setLog({ ...log, rating: e.target.value })}>
              <option value="">—</option>{[5, 4, 3, 2, 1].map(n => <option key={n}>{n}</option>)}
            </select></div>)}
        <div className="sm:col-span-4"><label className="label">Notes</label>
          <textarea className="input h-20" value={log.note} onChange={e => setLog({ ...log, note: e.target.value })}
            placeholder={log.kind === 'feedback' ? 'What did they say about our students or the process?' : 'What happened? e.g. "Hiring in January, call back after New Year"'} /></div>
        <div className="sm:col-span-4 flex items-center gap-3">
          <button className="btn">Save to log</button>
          <span className="text-xs text-vs-mute">An outcome moves the company to that stage. The follow-up date is pre-filled from the outcome; change it if they gave a date.</span>
        </div>
      </form>

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="card space-y-3">
          <h2 className="font-semibold">Contacts ({contacts.length})</h2>
          {contacts.map(k => (
            <div key={k.id} className="flex flex-wrap items-center gap-2 text-sm border-b border-white/5 pb-2">
              <span className="font-medium">{k.name}</span>
              {k.title && <span className="text-vs-mute">{k.title}</span>}
              <select className={`${WARMTH_PILL[k.warmth]} ml-auto`} value={k.warmth} onChange={e => setWarmth(k, e.target.value as Warmth)}>
                <option value="warm">warm</option><option value="cold">cold</option><option value="unknown">unknown</option>
              </select>
              <button className="btn-ghost text-xs" onClick={() => removeContact(k)}>Remove</button>
              <div className="w-full text-xs text-vs-mute flex flex-wrap gap-3">
                {k.email && <a className="underline" href={`mailto:${k.email}`}>{k.email}</a>}
                {k.phone && <a className="underline" href={`tel:${k.phone}`}>{k.phone}</a>}
                {k.linkedin && <a className="underline" href={k.linkedin} target="_blank" rel="noreferrer">LinkedIn</a>}
                <span>{acts.filter(a => a.contact_id === k.id).length} interactions</span>
              </div>
            </div>))}
          <form onSubmit={addContact} className="grid grid-cols-2 gap-2">
            <input className="input" placeholder="Name" value={contact.name} onChange={e => setContact({ ...contact, name: e.target.value })} required />
            <input className="input" placeholder="Title (HR, CTO…)" value={contact.title} onChange={e => setContact({ ...contact, title: e.target.value })} />
            <input className="input" placeholder="Email" type="email" value={contact.email} onChange={e => setContact({ ...contact, email: e.target.value })} />
            <input className="input" placeholder="Phone" value={contact.phone} onChange={e => setContact({ ...contact, phone: e.target.value })} />
            <input className="input" placeholder="LinkedIn URL" value={contact.linkedin} onChange={e => setContact({ ...contact, linkedin: e.target.value })} />
            <select className="input" value={contact.warmth} onChange={e => setContact({ ...contact, warmth: e.target.value as Warmth })}>
              <option value="unknown">Warmth: unknown</option><option value="warm">Warm (talks to us)</option><option value="cold">Cold</option>
            </select>
            <div><button className="btn-sm">Add contact</button></div>
          </form>
        </section>

        <form onSubmit={saveDetails} className="card grid grid-cols-2 gap-3 content-start">
          <h2 className="font-semibold col-span-2">Details</h2>
          <div><label className="label">Name</label><input className="input" value={edit.name} onChange={E('name')} required /></div>
          <div><label className="label">Website</label><input className="input" value={edit.website} onChange={E('website')} /></div>
          <div><label className="label">Industry</label>
            <ChoiceField value={edit.industry} options={withExisting(INDUSTRIES, [company.industry])} onChange={industry => setEdit({ ...edit, industry })} /></div>
          <div><label className="label">Location</label>
            <ChoiceField value={edit.location} options={withExisting(LOCATIONS, [company.location])} onChange={location => setEdit({ ...edit, location })} /></div>
          <div><label className="label">Owner (team email)</label><input className="input" value={edit.owner_email} onChange={E('owner_email')} /></div>
          <div><label className="label">Stage</label>
            <select className="input" value={edit.stage} onChange={E('stage')}>
              {COMPANY_STAGES.map(s => <option key={s} value={s}>{COMPANY_STAGE_LABELS[s]}</option>)}
            </select></div>
          <div><label className="label">Next follow-up</label><input className="input" type="date" value={edit.next_follow_up ?? ''} onChange={E('next_follow_up')} /></div>
          <div className="col-span-2"><label className="label">Notes</label><textarea className="input h-20" value={edit.notes} onChange={E('notes')} /></div>
          <div className="col-span-2 flex items-center gap-3">
            <button className="btn-sm">Save details</button>
            {saved && <span className="text-xs text-vs-mute">Saved</span>}
            {(staff.super || staff.coordinator) && <button type="button" className="btn-ghost text-xs ml-auto" onClick={removeCompany}>Delete company</button>}
          </div>
        </form>
      </div>

      <section className="card space-y-3">
        <h2 className="font-semibold">JDs and positions ({positions.length})</h2>
        {positions.map(p => {
          const list = apps.filter(a => a.position_id === p.id)
          const n = (s: PositionApplication['status']) => list.filter(a => a.status === s).length
          return (
            <div key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{p.role}</span>
              <span className={p.status === 'open' ? 'pill-ok' : 'pill-mute'}>{p.status}</span>
              <span className="text-vs-mute">{p.campuses.length ? p.campuses.join(', ') : 'All colleges'}</span>
              <span className="text-xs text-vs-mute ml-auto">
                {list.length} applied · {n('shortlisted')} shortlisted · {n('offered')} offered · {n('accepted')} accepted
              </span>
            </div>)
        })}
        <form onSubmit={addJd} className="grid sm:grid-cols-4 gap-2 pt-2 border-t border-white/5">
          <div className="sm:col-span-4 text-sm text-vs-mute">Got a JD? Add it as a position so pool students can apply. Manage applicants on the Positions page.</div>
          <input className="input" placeholder="Role" value={jd.role} onChange={e => setJd({ ...jd, role: e.target.value })} required />
          <ChoiceField value={jd.location} options={LOCATIONS} placeholder="Location…" onChange={location => setJd({ ...jd, location })} />
          <input className="input" placeholder="Stipend" value={jd.stipend} onChange={e => setJd({ ...jd, stipend: e.target.value })} />
          <input className="input" type="date" title="Apply by" value={jd.apply_by} onChange={e => setJd({ ...jd, apply_by: e.target.value })} />
          <textarea className="input sm:col-span-4 h-20" placeholder="Description / JD text" value={jd.description} onChange={e => setJd({ ...jd, description: e.target.value })} />
          <div className="sm:col-span-3 flex flex-wrap gap-4 text-sm items-center">
            {fixedCampus ? <span>Open to {fixedCampus} students</span> : <>
              {CAMPUSES.map(c => (
                <label key={c} className="flex gap-1.5 items-center">
                  <input type="checkbox" checked={jdCampuses.includes(c)}
                    onChange={e => setJdCampuses(e.target.checked ? [...jdCampuses, c] : jdCampuses.filter(x => x !== c))} />{c}
                </label>))}
              <span className="text-xs text-vs-mute">{jdCampuses.length ? '' : 'None ticked = all colleges'}</span>
            </>}
          </div>
          <div><button className="btn-sm">Add position</button></div>
        </form>
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Activity ({acts.length})</h2>
        {acts.length === 0 && <p className="text-sm text-vs-mute">Nothing logged yet.</p>}
        {acts.map(a => (
          <div key={a.id} className="text-sm border-b border-white/5 pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="pill-mute">{KIND_LABELS[a.kind]}</span>
              {contactName(a.contact_id) && <span>with {contactName(a.contact_id)}</span>}
              {a.outcome && <span className={COMPANY_STAGE_PILL[a.outcome]}>→ {COMPANY_STAGE_LABELS[a.outcome]}</span>}
              {a.rating && <span className="pill-info">{'★'.repeat(a.rating)}{'☆'.repeat(5 - a.rating)}</span>}
              {a.follow_up_on && <span className="text-xs text-vs-mute">follow up {fmtDate(a.follow_up_on)}</span>}
              <span className="text-xs text-vs-mute ml-auto">{a.created_by} · {fmtDateTime(a.created_at)}</span>
              {(staff.super || staff.coordinator || a.created_by === profile?.email?.toLowerCase()) &&
                <button className="btn-ghost text-xs" onClick={() => removeLog(a)}>Delete</button>}
            </div>
            {a.note && <p className="mt-1 whitespace-pre-wrap">{a.note}</p>}
          </div>))}
      </section>

      {(staff.super || staff.coordinator) && (
        <section className="card space-y-2">
          <div className="flex items-center gap-2">
            <h2 className="font-semibold">Change history ({history.length})</h2>
            <span className="text-xs text-vs-mute">Every edit to this company, its contacts, calls and positions.</span>
            <button className="btn-ghost text-xs ml-auto" onClick={() => setShowHistory(!showHistory)}>{showHistory ? 'Hide' : 'Show'}</button>
          </div>
          {showHistory && history.map(h => (
            <div key={h.id} className="text-xs flex flex-wrap gap-2 border-b border-white/5 pb-1">
              <span className="text-vs-mute whitespace-nowrap">{fmtDateTime(h.at)}</span>
              <span>{h.actor_email ?? 'system'}</span>
              <span className="pill-mute">{AREA_LABELS[h.table_name] ?? h.table_name}{h.table_name !== 'ip_companies' ? ` · ${rowName(h)}` : ''}</span>
              <span className="w-full sm:w-auto">{describe(h).join(' · ')}</span>
            </div>))}
        </section>)}
    </div>
  )
}
