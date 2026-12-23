import { useMemo, useRef, useState } from 'react'
import { downloadCsv, supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useAdminCampus } from '../lib/adminCampus'
import { readTable } from '../lib/excel'
import { localIso } from '../lib/placementData'
import { beforeCopy, FIELD_LABELS, planUidUpdate, type UidRow, type UidStatus } from '../lib/studentUpdate'
import type { StudentRecord } from '../lib/types'

const STATUS: Record<UidStatus, { label: string; pill: string }> = {
  update: { label: 'Will update', pill: 'pill-ok' }, check: { label: 'Check name', pill: 'pill-warn' },
  same: { label: 'No change', pill: 'pill-mute' }, not_found: { label: 'Not found', pill: 'pill-mute' }, error: { label: 'Error', pill: 'pill-bad' },
}

/** Rows needing a decision first */
const ORDER: UidStatus[] = ['check', 'error', 'not_found', 'update', 'same']

/**
 * Updates existing students by Student ID (uid), e.g. from the attendance report.
 * Only the columns in the sheet change, blank cells are skipped, nothing is
 * added or deleted, and a copy of the current values is downloaded first.
 */
export default function StudentUidUpdate({ records, onDone }: { records: StudentRecord[]; onDone: () => void }) {
  const { staff } = useAuth()
  const { colleges } = useAdminCampus()
  const [sheet, setSheet] = useState<{ name: string; table: unknown[][] } | null>(null)
  const [ticked, setTicked] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const saving = useRef(false)

  const plan = useMemo(() => sheet && planUidUpdate(sheet.table, records, { mine: colleges, isSuper: staff.super }), [sheet, records, colleges, staff.super])
  const go = (r: UidRow) => r.changes.length > 0 && (r.status === 'update' || (r.status === 'check' && ticked.has(r.uid)))
  const rows = plan?.rows ?? []
  const todo = rows.filter(go)
  const count = (s: UidStatus) => rows.filter(r => r.status === s).length

  async function onFile(f: File | undefined) {
    setSheet(null); setTicked(new Set()); setMsg(null)
    if (!f) return
    try {
      if (!/\.(csv|xlsx)$/i.test(f.name)) throw new Error('choose a .csv or .xlsx file')
      setSheet({ name: f.name, table: await readTable(f, true) })
    } catch (e) { setMsg(`Could not read the file: ${(e as Error).message}`) }
  }

  async function apply() {
    if (!plan || !todo.length || saving.current) return
    saving.current = true; setBusy(true); setMsg(null)
    // A copy of the current values of every record about to change, kept by the admin
    const copy = beforeCopy(todo, records, plan.fields)
    downloadCsv(`student-values-before-update-${localIso()}.csv`, copy.header, copy.rows)
    let done = 0
    const failed: string[] = []
    const queue = [...todo]
    async function worker() {
      for (let r = queue.shift(); r; r = queue.shift()) {
        // Only the records shown in the preview, only the changed columns
        const { data, error } = await supabase.from('ip_student_records').update(r.set).in('email', r.emails).select('email')
        if (error || (data ?? []).length !== r.emails.length) failed.push(`${r.uid}: ${error?.message ?? `${(data ?? []).length} of ${r.emails.length} records saved`}`)
        else done++
      }
    }
    await Promise.all(Array.from({ length: 6 }, worker))
    saving.current = false; setBusy(false)
    setMsg(failed.length
      ? `${done} students updated, ${failed.length} not: ${failed.slice(0, 5).join('; ')}${failed.length > 5 ? '…' : ''}. Upload the same file again to retry: students already updated show "No change".`
      : `${done} students updated. A copy of their earlier values was downloaded.`)
    setSheet(null); onDone()
  }

  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Update students by Student ID</h2>
      <p className="text-sm text-vs-mute">
        For attendance, CGPA, SGPA and similar updates. Students are matched by <b>Student ID</b> (and college, if the sheet has it), not email,
        and every record with that ID gets the value. Only these columns change: {Object.values(FIELD_LABELS).join(', ')}.
        Blank cells are skipped, nothing is added or deleted, and a copy of the current values downloads before saving.
      </p>
      <input type="file" accept=".csv,.xlsx" className="text-sm" disabled={busy} onClick={e => { e.currentTarget.value = '' }} onChange={e => onFile(e.target.files?.[0])} />
      {(msg || plan?.error) && <p className="text-sm text-amber-600" role="status">{msg || plan?.error}</p>}

      {plan && !plan.error && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm">Updating <b>{plan.fields.map(f => FIELD_LABELS[f]).join(', ')}</b> from {sheet?.name}:</span>
            {(Object.keys(STATUS) as UidStatus[]).filter(count).map(s => <span key={s} className={STATUS[s].pill}>{count(s)} {STATUS[s].label}</span>)}
            <div className="ml-auto flex gap-2">
              <button className="btn-ghost" disabled={busy} onClick={() => setSheet(null)}>Cancel</button>
              <button className="btn" disabled={busy || !todo.length} onClick={apply}>{busy ? 'Saving…' : `Update ${todo.length} student${todo.length === 1 ? '' : 's'}`}</button>
            </div>
          </div>
          {plan.ignoredColumns.length > 0 && <p className="text-xs text-vs-mute">Not used: {plan.ignoredColumns.join(', ')}</p>}
          <div className="overflow-auto max-h-[60vh]">
            <table className="table min-w-[900px]">
              <thead><tr><th>Row</th><th>Student ID</th><th>Student</th><th>Status</th><th>Change</th><th>Records</th></tr></thead>
              <tbody>{[...rows].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.line - b.line).map(r => (
                <tr key={r.line}>
                  <td>{r.line}</td><td>{r.uid || '—'}</td>
                  <td>{r.name || '—'}<div className="text-xs text-vs-mute">{r.campus}</div></td>
                  <td className="max-w-[24rem]">
                    <span className={STATUS[r.status].pill}>{STATUS[r.status].label}</span>
                    {r.status === 'check' && r.changes.length > 0 && (
                      <label className="flex gap-2 items-center text-xs mt-1"><input type="checkbox" disabled={busy} checked={ticked.has(r.uid)} onChange={e => {
                        const n = new Set(ticked); if (e.target.checked) n.add(r.uid); else n.delete(r.uid); setTicked(n)
                      }} />Same student, update</label>)}
                    {r.reasons.map((x, i) => <div key={i} className="text-xs text-vs-mute mt-1">{x}</div>)}
                  </td>
                  <td className="text-xs">{r.changes.map(c => <div key={c.field}>{FIELD_LABELS[c.field]}: {c.from ?? '—'} → <b>{c.to}</b></div>)}</td>
                  <td>{r.emails.length || '—'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
