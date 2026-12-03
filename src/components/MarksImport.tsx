import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { parseMarksFile, marksTemplateCsv, MARKS_COLUMNS, type MarksParseResult } from '../lib/excel'

/** Bulk import of Class 10/12 % and Sem 1-8 SGPA. Imported marks are approved straight away. */
export default function MarksImport() {
  const { profile } = useAuth()
  const [parsed, setParsed] = useState<MarksParseResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  async function onFile(f: File | undefined) {
    if (!f) return
    setMsg(null)
    try { setParsed(await parseMarksFile(f)) } catch (e) { setMsg(`Could not read file: ${(e as Error).message}`) }
  }

  async function importRows() {
    if (!parsed?.rows.length) return
    setBusy(true)
    const now = new Date().toISOString()
    const rows = parsed.rows.map(r => ({ ...r, status: 'approved', review_note: 'Imported', reviewed_by: profile!.id, reviewed_at: now, updated_at: now }))
    for (let i = 0; i < rows.length; i += 500) {
      const { error } = await supabase.from('ip_marks').upsert(rows.slice(i, i + 500), { onConflict: 'email,term' })
      if (error) { setBusy(false); return setMsg(error.message) }
    }
    setBusy(false); setMsg(`Imported ${rows.length} marks for ${parsed.students} students.`); setParsed(null)
  }

  function downloadTemplate() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([marksTemplateCsv()], { type: 'text/csv' }))
    a.download = 'marks-template.csv'; a.click()
  }

  return (
    <section className="card space-y-3">
      <h2 className="text-lg font-semibold">Import marks</h2>
      <p className="text-sm text-vs-mute">One row per student. Columns: <code className="text-xs">{MARKS_COLUMNS.join(', ')}</code> (Class 10/12 in %, semesters as SGPA). Blank cells are skipped; existing marks are replaced.</p>
      <div className="flex flex-wrap gap-2 items-center">
        <input type="file" accept=".xlsx,.csv" onChange={e => onFile(e.target.files?.[0])} className="text-sm" />
        <button className="btn-ghost" onClick={downloadTemplate}>Download template</button>
      </div>
      {parsed && (
        <div className="space-y-2 text-sm">
          <p><b>{parsed.rows.length}</b> marks for <b>{parsed.students}</b> students ready to import.</p>
          {parsed.errors.length > 0 && <ul className="text-rose-300 max-h-32 overflow-auto">{parsed.errors.map(e => <li key={e}>{e}</li>)}</ul>}
          <div className="flex gap-2"><button className="btn" disabled={busy || !parsed.rows.length} onClick={importRows}>{busy ? 'Importing…' : 'Import'}</button>
            <button className="btn-ghost" onClick={() => setParsed(null)}>Cancel</button></div>
        </div>
      )}
      {msg && <p className="text-sm text-amber-200">{msg}</p>}
    </section>
  )
}
