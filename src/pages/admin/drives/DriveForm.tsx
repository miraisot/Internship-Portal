import { FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { leadCollegeText, leadColleges, leadInView } from '../../../lib/leads'
import { usePlacementData } from '../../../lib/placementData'
import {
  COMPANY_RATING_LABELS, DRIVE_MODE_LABELS, DRIVE_STAGE_LABELS, TECHNOLOGIES,
  type Campus, type CompanyRating, type DriveMode, type DriveStage, type HrLead, type Position,
} from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { Field, PageHeader, SchemaNotice } from '../../../components/ui'
import { useCanEditDrive } from './shared'

const blank = {
  company: '', hr_lead_id: '' as string, role: '', interview_date: '', technology: '', openings: '', stipend: '', stipend_amount: '',
  experience: '', qualification: '', drive_stage: 'planned' as DriveStage, mode: 'campus' as DriveMode, location: '', coordinator: '',
  apply_by: '', description: '', pool_only: true, min_cgpa: '', max_backlogs: '', batches: '',
  // staff-only notes (ip_position_notes)
  video_testimonial: false, feedback: '', note: '', company_rating: '' as CompanyRating,
}
type Form = typeof blank
const num = (s: string) => (s.trim() === '' ? null : Number(s))
const str = (v: unknown) => (v == null ? '' : String(v))

/** Searchable company field: picks an HR lead (links the drive to it) or takes a new name. */
function CompanyPicker({ value, leads, onPick }: { value: string; leads: HrLead[]; onPick: (company: string, lead: HrLead | null) => void }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const needle = value.trim().toLowerCase()
  const matches = leads.filter(l => !needle || l.company.toLowerCase().includes(needle))
    .sort((a, b) => a.company.trim().localeCompare(b.company.trim()))
  return (
    <div className="relative" ref={box}>
      <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-vs-mute" />
      <input className="input !pl-9" placeholder="Search company" value={value} required autoComplete="off"
        onFocus={() => setOpen(true)} onChange={e => { onPick(e.target.value, null); setOpen(true) }} />
      {open && matches.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full max-h-80 overflow-auto rounded-lg border border-vs-border bg-vs-card shadow-lg pb-1">
          <li className="sticky top-0 bg-vs-card border-b border-vs-border px-3 py-1.5 text-xs text-vs-mute">
            {matches.length} HR lead{matches.length === 1 ? '' : 's'}{needle ? ' found' : ' · scroll, or type to search'}</li>
          {matches.map(l => (
            <li key={l.id}>
              <button type="button" className="w-full text-left px-3 py-2 hover:bg-vs-panel" onClick={() => { onPick(l.company, l); setOpen(false) }}>
                <div className="text-sm font-medium">{l.company}</div>
                <div className="text-xs text-vs-mute">{[l.hr_name, l.technology, leadCollegeText(l)].filter(Boolean).join(' · ')}</div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Create a drive (/admin/drives/new, optionally ?lead=<HR lead>) or edit one (/admin/drives/:id/edit). */
export default function DriveForm() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const nav = useNavigate()
  const { staff, canEditPipeline } = useAuth()
  const { campus, fixed: fixedCampus, colleges, inView } = useAdminCampus()
  const { d, error, newSchemaMissing } = usePlacementData()
  const canEdit = useCanEditDrive()
  const [f, setF] = useState<Form>(blank)
  const [campuses, setCampuses] = useState<Campus[]>(fixedCampus ? [fixedCampus] : campus ? [campus] : [])
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const v2 = !newSchemaMissing
  const existing: Position | undefined = id ? d?.positions.find(p => p.id === id) : undefined

  // Fill the form once the data is in: the drive being edited, or the HR lead it starts from.
  useEffect(() => {
    if (!d || ready) return
    if (existing) {
      const n = d.notes.find(x => x.position_id === existing.id)
      setF({
        ...blank, company: existing.company, hr_lead_id: existing.hr_lead_id ?? '', role: existing.role, interview_date: existing.interview_date ?? '',
        technology: existing.technology ?? '', openings: str(existing.openings), stipend: existing.stipend, stipend_amount: str(existing.stipend_amount),
        experience: existing.experience ?? '', qualification: existing.qualification ?? '', drive_stage: existing.drive_stage ?? 'planned',
        mode: existing.mode ?? 'campus', location: existing.location, coordinator: existing.coordinator ?? '', apply_by: existing.apply_by ?? '',
        description: existing.description, pool_only: existing.pool_only, min_cgpa: str(existing.min_cgpa), max_backlogs: str(existing.max_backlogs),
        batches: existing.batches.join(', '),
        video_testimonial: n?.video_testimonial ?? false, feedback: n?.feedback ?? '', note: n?.note ?? '', company_rating: n?.company_rating ?? '',
      })
      setCampuses(existing.campuses)
    } else {
      const lead = d.leads.find(l => l.id === params.get('lead'))
      if (lead) {
        setF(x => ({ ...x, company: lead.company, hr_lead_id: lead.id, technology: lead.technology, coordinator: lead.coordinator, location: lead.address.split(',').at(-1)?.trim() ?? '' }))
        // The lead's colleges this admin manages. None (an outside college only): keep the current
        // choice, because an empty list would open the drive to every college.
        const cs = leadColleges(lead).filter(c => colleges.includes(c))
        if (!fixedCampus && cs.length) setCampuses(cs)
      }
    }
    setReady(true)
  }, [d, existing, ready, params, fixedCampus, colleges])

  const leads = useMemo(() => (d?.leads ?? []).filter(l => leadInView(l, inView)), [d, inView])
  const suggest = (k: 'location' | 'coordinator') => [...new Set((d?.positions ?? []).map(p => p[k] ?? '').filter(Boolean))].sort()

  if (!canEditPipeline) return <Navigate to="/admin/drives" replace />
  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>
  if (id && !existing) return <p className="text-vs-mute">Drive not found.</p>
  if (existing && !canEdit(existing)) return <Navigate to={`/admin/drives/${existing.id}`} replace />

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function save(e: FormEvent) {
    e.preventDefault(); setErr(null)
    if (!staff.super && !fixedCampus && campuses.length === 0) return setErr('Tick at least one college this drive is open to.')
    if (staff.super && campuses.length === 0 && !confirm('No college ticked: this drive will be open to students of every college. Continue?')) return
    setBusy(true)
    const row: Record<string, unknown> = {
      company: f.company.trim(), role: f.role.trim(), location: f.location.trim(), stipend: f.stipend.trim(), description: f.description,
      apply_by: f.apply_by || null, stipend_amount: num(f.stipend_amount), min_cgpa: num(f.min_cgpa), max_backlogs: num(f.max_backlogs),
      batches: f.batches.split(',').map(s => s.trim()).filter(Boolean), pool_only: f.pool_only,
      campuses: fixedCampus ? [fixedCampus] : campuses,
    }
    if (v2) Object.assign(row, {
      hr_lead_id: f.hr_lead_id || null, interview_date: f.interview_date || null, technology: f.technology, openings: num(f.openings),
      experience: f.experience.trim(), qualification: f.qualification.trim(), drive_stage: f.drive_stage, mode: f.mode, coordinator: f.coordinator.trim(),
    })
    const res = existing
      ? await supabase.from('ip_positions').update(row).eq('id', existing.id).select('id').single()
      : await supabase.from('ip_positions').insert(row).select('id').single()
    if (res.error) { setBusy(false); return setErr(res.error.message) }
    const pid = (res.data as { id: string }).id
    if (v2) {
      const notes = { position_id: pid, video_testimonial: f.video_testimonial, feedback: f.feedback, note: f.note, company_rating: f.company_rating, updated_at: new Date().toISOString() }
      const hasNotes = f.video_testimonial || f.feedback || f.note || f.company_rating || d!.notes.some(x => x.position_id === pid)
      if (hasNotes) {
        const nr = await supabase.from('ip_position_notes').upsert(notes, { onConflict: 'position_id' })
        if (nr.error) { setBusy(false); return setErr(`Drive saved, but the notes were not: ${nr.error.message}`) }
      }
    }
    nav(`/admin/drives/${pid}`)
  }

  return (
    <div>
      {newSchemaMissing && <SchemaNotice />}
      <PageHeader title={existing ? 'Edit drive details' : 'Create a drive'} back={existing ? `/admin/drives/${existing.id}` : '/admin/drives'}
        sub={existing ? `${existing.company} · ${existing.role}` : 'Fields marked * are required'} />

      <form onSubmit={save} className="card space-y-6">
        <div>
          <h2 className="section-title mb-4"><Icon name="building" />Drive</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Field label="Company" required className="sm:col-span-2">
              <CompanyPicker value={f.company} leads={leads} onPick={(company, lead) => setF(x => ({
                ...x, company, hr_lead_id: lead?.id ?? '',
                ...(lead && !x.technology ? { technology: lead.technology } : {}), ...(lead && !x.coordinator ? { coordinator: lead.coordinator } : {}),
              }))} />
              {f.hr_lead_id && <span className="block text-[11px] text-emerald-700 mt-1">Linked to the HR lead for this company</span>}
            </Field>
            {v2 && <Field label="Interview date" required><input className="input" type="date" value={f.interview_date} onChange={set('interview_date')} required /></Field>}
            <Field label="Profile" required><input className="input" placeholder="e.g. Frontend developer intern" value={f.role} onChange={set('role')} required /></Field>

            {v2 && <Field label="Technology">
              <select className="input" value={f.technology} onChange={set('technology')}>
                <option value="">Select a technology</option>
                {[...TECHNOLOGIES, ...(f.technology && !(TECHNOLOGIES as readonly string[]).includes(f.technology) ? [f.technology] : [])].map(t => <option key={t}>{t}</option>)}
              </select></Field>}
            {v2 && <Field label="Openings"><input className="input" type="number" min={0} placeholder="Number of openings" value={f.openings} onChange={set('openings')} /></Field>}
            <Field label="Salary"><input className="input" placeholder="CTC / stipend, e.g. ₹20,000 / month" value={f.stipend} onChange={set('stipend')} /></Field>
            {v2 && <Field label="Experience"><input className="input" placeholder="0-1 years" value={f.experience} onChange={set('experience')} /></Field>}

            {v2 && <Field label="Qualification"><input className="input" placeholder="BCA / B.Tech" value={f.qualification} onChange={set('qualification')} /></Field>}
            {v2 && <Field label="Drive stage">
              <select className="input" value={f.drive_stage} onChange={set('drive_stage')}>
                {Object.entries(DRIVE_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
            {v2 && <Field label="Mode" required>
              <select className="input" value={f.mode} onChange={set('mode')} required>
                {Object.entries(DRIVE_MODE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>}
            <Field label="Location" required>
              <input className="input" list="drive-locations" placeholder="City" value={f.location} onChange={set('location')} required />
              <datalist id="drive-locations">{suggest('location').map(x => <option key={x} value={x} />)}</datalist></Field>

            {v2 && <Field label="Coordinator" required>
              <input className="input" list="drive-coordinators" placeholder="Placement coordinator" value={f.coordinator} onChange={set('coordinator')} required />
              <datalist id="drive-coordinators">{suggest('coordinator').map(x => <option key={x} value={x} />)}</datalist></Field>}
            {v2 && <Field label="Video testimonial">
              <select className="input" value={f.video_testimonial ? 'yes' : 'no'} onChange={e => setF({ ...f, video_testimonial: e.target.value === 'yes' })}>
                <option value="no">No</option><option value="yes">Yes</option></select></Field>}
            <Field label="Apply by"><input className="input" type="date" value={f.apply_by} onChange={set('apply_by')} /></Field>
            <Field label="Stipend ₹ / month" hint="Number only, for analytics"><input className="input" type="number" min={0} value={f.stipend_amount} onChange={set('stipend_amount')} /></Field>
          </div>
        </div>

        <div className="border-t border-vs-border pt-6">
          <h2 className="section-title mb-4"><Icon name="users" />Who can apply</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-4">
            <Field label="Students">
              <select className="input" value={f.pool_only ? 'pool' : 'all'} onChange={e => setF({ ...f, pool_only: e.target.value === 'pool' })}>
                <option value="pool">Talent pool students only</option><option value="all">Any student meeting the criteria</option></select></Field>
            <Field label="Min CGPA"><input className="input" type="number" step="0.01" min={0} max={10} value={f.min_cgpa} onChange={set('min_cgpa')} /></Field>
            <Field label="Max backlogs"><input className="input" type="number" min={0} value={f.max_backlogs} onChange={set('max_backlogs')} /></Field>
            <Field label="Batches" hint="Comma separated; blank = every batch"><input className="input" placeholder="2023-27, 2024-28" value={f.batches} onChange={set('batches')} /></Field>
            <div className="sm:col-span-2 lg:col-span-4">
              <span className="label">Open to</span>
              {fixedCampus ? <p className="text-sm">{fixedCampus} students</p> : (
                <div className="flex flex-wrap items-center gap-5 text-sm">
                  {colleges.map(c => (
                    <label key={c} className="flex gap-2 items-center">
                      <input type="checkbox" checked={campuses.includes(c)} onChange={e => setCampuses(e.target.checked ? [...campuses, c] : campuses.filter(x => x !== c))} />{c}
                    </label>))}
                  <span className="text-xs text-vs-mute">{campuses.length ? '' : staff.super ? 'None ticked = every college' : 'Tick at least one'}</span>
                </div>)}
            </div>
            <Field label="Description (students see this)" className="sm:col-span-2 lg:col-span-4">
              <textarea className="input h-24" value={f.description} onChange={set('description')} /></Field>
          </div>
        </div>

        {v2 && (
          <div className="border-t border-vs-border pt-6">
            <h2 className="section-title mb-1"><Icon name="file" />Internal notes</h2>
            <p className="text-xs text-vs-mute mb-4">Only admins see these; students never do.</p>
            <div className="grid sm:grid-cols-2 gap-x-5 gap-y-4">
              <Field label="Feedback"><textarea className="input h-24" placeholder="Feedback…" value={f.feedback} onChange={set('feedback')} /></Field>
              <Field label="Note"><textarea className="input h-24" placeholder="Note…" value={f.note} onChange={set('note')} /></Field>
              <Field label="Status">
                <select className="input" value={f.company_rating} onChange={set('company_rating')}>
                  <option value="">Not rated</option>
                  {Object.entries(COMPANY_RATING_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            </div>
          </div>
        )}

        {err && <p className="text-sm text-rose-300">{err}</p>}
        <div className="flex gap-3 border-t border-vs-border pt-5">
          <Link to={existing ? `/admin/drives/${existing.id}` : '/admin/drives'} className="btn-ghost">Cancel</Link>
          <button className="btn min-w-[10rem]" disabled={busy}>{busy ? 'Saving…' : existing ? 'Save changes' : 'Submit'}</button>
        </div>
      </form>
    </div>
  )
}
