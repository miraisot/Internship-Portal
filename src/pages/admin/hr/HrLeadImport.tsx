import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { downloadCsv, fetchAll, supabase } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { readTable } from '../../../lib/excel'
import { contactText, leadContacts } from '../../../lib/contacts'
import { leadCollegeText } from '../../../lib/leads'
import { LEAD_IMPORT_HEADER, MAX_IMPORT_ROWS, leadTemplateRow, notImportedRows, planLeads, type PlannedLead, type PlanStatus } from '../../../lib/leadImport'
import { localIso } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import { leadSaveError } from '../../../lib/leadOverview'
import { LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, type Campus, type HrLead } from '../../../lib/types'
import { PageHeader } from '../../../components/ui'

const STATUS: Record<PlanStatus, { label: string; pill: string }> = {
  ready: { label: 'Ready', pill: 'pill-ok' }, check: { label: 'Check', pill: 'pill-warn' },
  duplicate: { label: 'Duplicate', pill: 'pill-mute' }, error: { label: 'Error', pill: 'pill-bad' },
}
interface Sheet { name: string; table: unknown[][]; existing: HrLead[] }
interface Done { added: number; skipped: { rows: number[]; reason: string }[] }

const loadLeads = () => fetchAll<HrLead>((a, b) => supabase.from('ip_hr_leads').select('*').order('id').range(a, b))

/** Bulk add of HR leads from a CSV / Excel sheet. Only ever inserts: existing leads are never changed. */
export default function HrLeadImport() {
  const { staff, profile, canEditPipeline } = useAuth()
  const { campus, colleges } = useAdminCampus()
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [defaultCampus, setDefaultCampus] = useState<Campus | ''>(campus)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<Done | null>(null)
  // One id per lead of this file, kept over retries: the same lead can't be saved twice
  const ids = useRef(new Map<string, string>())
  const saving = useRef(false)

  const plan = (s: Sheet) => planLeads(s.table, { existing: s.existing, mine: colleges, isSuper: staff.super, defaultCampus, today: localIso() })
  const preview = useMemo(() => sheet && plan(sheet), [sheet, defaultCampus, colleges, staff.super])
  const willAdd = (l: PlannedLead) => l.status === 'ready' || (l.status === 'check' && ticked.has(l.key))

  if (!canEditPipeline) return <p className="text-vs-mute">Only special and approved admins can add HR leads. <Link to="/admin/hr-leads" className="text-vs-accent">Back</Link></p>

  function reset() { setSheet(null); setTicked(new Set()); setErr(null); setDone(null); ids.current = new Map() }

  async function onFile(f: File | undefined) {
    if (!f) return
    reset(); setBusy(true)
    try {
      if (!/\.(csv|xlsx)$/i.test(f.name)) throw new Error('Choose a .csv or .xlsx file (save an old .xls file as .xlsx first).')
      const table = await readTable(f, true)
      setSheet({ name: f.name, table, existing: await loadLeads() })
    } catch (e) { setErr(`Could not read the file: ${(e as Error).message}`) }
    setBusy(false)
  }

  async function importLeads() {
    if (!sheet || saving.current) return
    saving.current = true; setBusy(true); setErr(null)
    try {
      // Check again against the database as it is now: someone may have added leads since the preview
      const now = await loadLeads()
      const mine = new Set(ids.current.values())
      const saved = new Set(now.filter(l => mine.has(l.id)).map(l => l.id))   // an earlier try that did go through
      const existing = now.filter(l => !mine.has(l.id))
      const { leads } = plan({ ...sheet, existing })
      const isSaved = (l: PlannedLead) => saved.has(ids.current.get(l.key) ?? '')
      const add = leads.filter(l => willAdd(l) && !isSaved(l))
      for (const l of add) if (!ids.current.has(l.key)) ids.current.set(l.key, crypto.randomUUID())

      if (add.length) {
        // One request = one transaction: either every lead is added or none
        const stamp = new Date().toISOString()
        const { error } = await supabase.from('ip_hr_leads')
          .insert(add.map(l => ({ ...l.lead, id: ids.current.get(l.key), created_by: profile?.id ?? null, updated_at: stamp })))
        if (error) throw new Error(leadSaveError(error.message))
      }
      setDone({
        added: add.length + saved.size,
        skipped: leads.filter(l => !willAdd(l) && !isSaved(l)).map(l => ({ rows: l.rows, reason: l.reasons.join(' ') })),
      })
      setSheet({ ...sheet, existing })
    } catch (e) {
      setErr(`The import did not finish: ${(e as Error).message}. Existing leads were not touched. You can press Import again: leads that were already saved are not added twice.`)
    }
    saving.current = false; setBusy(false)
  }

  function downloadSkipped() {
    if (!sheet || !done) return
    const t = notImportedRows(sheet.table, done.skipped)
    downloadCsv('hr-leads-not-imported.csv', t.header, t.rows)
  }

  const leads = preview?.leads ?? []
  const count = (s: PlanStatus) => leads.filter(l => l.status === s).length
  const adding = leads.filter(willAdd).length
  const skippedRows = done?.skipped.reduce((n, s) => n + s.rows.length, 0) ?? 0

  return (
    <div>
      <PageHeader title="Import HR leads" icon="phone" back="/admin/hr-leads" sub="Add many leads from one CSV or Excel file. Existing leads are never changed." />

      <section className="card space-y-4 mb-5">
        <ol className="text-sm text-vs-mute list-decimal pl-5 space-y-1">
          <li>Download the template and fill one row per contact. Only <b>Company name</b> is required, and the example row is ignored.</li>
          <li>For several contacts at one company, repeat the company name: they become one lead.</li>
          <li>Write dates as day-month-year. Use up to {MAX_IMPORT_ROWS} rows per file; in Excel only the first sheet is read.</li>
          <li>Upload the file and check the preview. Nothing is saved until you press Import.</li>
        </ol>
        <div className="flex flex-wrap items-end gap-4">
          <button type="button" className="btn-ghost" onClick={() => downloadCsv('hr-leads-template.csv', LEAD_IMPORT_HEADER, [leadTemplateRow])}>Download template</button>
          <label className="block">
            <span className="label">College for rows where it is empty</span>
            <select className="input !w-auto" value={defaultCampus} disabled={busy || !!done} onChange={e => setDefaultCampus(e.target.value as Campus | '')}>
              <option value="">None (show as an error)</option>
              {colleges.map(c => <option key={c}>{c}</option>)}
            </select>
          </label>
          <label className="block">
            <span className="label">CSV or Excel file</span>
            {/* Cleared on click, so the same file can be picked again after fixing it */}
            <input type="file" accept=".csv,.xlsx" className="text-sm" disabled={busy} onClick={e => { e.currentTarget.value = '' }} onChange={e => onFile(e.target.files?.[0])} />
          </label>
        </div>
        {busy && <p className="text-sm text-vs-mute" role="status">Working…</p>}
        {(err || preview?.error) && <p className="text-sm text-rose-500" role="alert">{err || preview?.error}</p>}
      </section>

      {done && (
        <section className="card space-y-3" role="status">
          <h2 className="font-semibold">{done.added} lead{done.added === 1 ? '' : 's'} added{skippedRows > 0 && `, ${skippedRows} row${skippedRows === 1 ? '' : 's'} not imported`}</h2>
          {skippedRows > 0 && <p className="text-sm text-vs-mute">Download the rows that were not imported, fix them using the reason in the last column, and upload that file.</p>}
          <div className="flex flex-wrap gap-2">
            <Link to="/admin/hr-leads" className="btn">View HR leads</Link>
            {skippedRows > 0 && <button type="button" className="btn-ghost" onClick={downloadSkipped}>Download rows not imported</button>}
            <button type="button" className="btn-ghost" onClick={reset}>Import another file</button>
          </div>
        </section>
      )}

      {!done && sheet && preview && !preview.error && (
        <section className="card">
          <div className="flex flex-wrap items-center gap-2 mb-3">
            <h2 className="font-semibold mr-2">Preview of {sheet.name}</h2>
            {(Object.keys(STATUS) as PlanStatus[]).filter(count).map(s => <span key={s} className={STATUS[s].pill}>{count(s)} {STATUS[s].label}</span>)}
            <div className="ml-auto flex gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={reset}>Cancel</button>
              <button type="button" className="btn" disabled={busy || !adding} onClick={importLeads}>{busy ? 'Working…' : `Import ${adding} lead${adding === 1 ? '' : 's'}`}</button>
            </div>
          </div>
          {preview.ignoredColumns.length > 0 && (
            <p className="text-sm text-amber-600 mb-3">These columns are not recognised and will not be saved: <b>{preview.ignoredColumns.join(', ')}</b>. Rename them to match the template if you need them.</p>)}
          <div className="overflow-auto max-h-[65vh]">
            <table className="table min-w-[1000px]">
              <thead><tr><th>Row</th><th>Status</th><th>Company</th><th>Contacts</th><th>College</th><th>Source</th><th>Stage</th><th>Lead date</th><th>Next follow-up</th></tr></thead>
              <tbody>{leads.map(l => (
                <tr key={l.key}>
                  <td>{l.rows.join(', ')}</td>
                  <td className="min-w-[14rem] max-w-[22rem]">
                    <span className={STATUS[l.status].pill}>{STATUS[l.status].label}</span>
                    {l.status === 'check' && (
                      <label className="flex gap-2 items-center text-xs mt-1">
                        <input type="checkbox" checked={ticked.has(l.key)} disabled={busy} onChange={e => {
                          const next = new Set(ticked)
                          if (e.target.checked) next.add(l.key); else next.delete(l.key)
                          setTicked(next)
                        }} />Add anyway
                      </label>)}
                    {[...l.reasons, ...l.notes].map((r, i) => <div key={i} className="text-xs text-vs-mute mt-1">{r}</div>)}
                  </td>
                  <td className="font-medium">{l.lead.company || '—'}</td>
                  <td>{leadContacts(l.lead).map((c, i) => <div key={i} className="text-xs">{contactText(c)}</div>)}</td>
                  <td>{leadCollegeText(l.lead) || '—'}</td>
                  <td>{LEAD_SOURCE_LABELS[l.lead.lead_source]}</td>
                  <td>{LEAD_STAGE_LABELS[l.lead.lead_stage]}</td>
                  <td className="whitespace-nowrap">{fmtDate(l.lead.lead_date)}</td>
                  <td className="whitespace-nowrap">{fmtDate(l.lead.next_follow_up)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
