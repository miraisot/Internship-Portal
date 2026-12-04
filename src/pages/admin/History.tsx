import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDateTime } from '../../lib/useStudentData'
import { localIso } from '../../lib/crm'
import { AREA_LABELS, auditCsv, describe, rowName, type AuditRow } from '../../lib/audit'

const PAGE = 100
const PLACEMENT = ['ip_companies', 'ip_company_contacts', 'ip_company_activities', 'ip_positions', 'ip_position_applications', 'ip_readiness']
const ACTION_PILL = { insert: 'pill-ok', update: 'pill-info', delete: 'pill-bad' } as const

// Every change to portal data: who, when, what. Super admins see all areas;
// coordinators see the placement side. Rows can't be edited or deleted.
export default function History() {
  const { staff } = useAuth()
  const areas = staff.super ? Object.keys(AREA_LABELS) : PLACEMENT
  const [rows, setRows] = useState<AuditRow[]>([])
  const [area, setArea] = useState('')
  const [action, setAction] = useState('')
  const [who, setWho] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [more, setMore] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  function query() {
    let q = supabase.from('ip_audit_log').select('*').order('at', { ascending: false })
    if (area) q = q.eq('table_name', area)
    if (action) q = q.eq('action', action)
    if (who.trim()) q = q.ilike('actor_email', `%${who.trim()}%`)
    if (from) q = q.gte('at', new Date(`${from}T00:00:00`).toISOString())
    if (to) q = q.lt('at', new Date(new Date(`${to}T00:00:00`).getTime() + 86400000).toISOString())
    return q
  }
  async function load(append = false) {
    setErr(null)
    const offset = append ? rows.length : 0
    const { data, error } = await query().range(offset, offset + PAGE - 1)
    if (error) return setErr(error.message)
    const got = (data as AuditRow[]) ?? []
    setRows(append ? [...rows, ...got] : got); setMore(got.length === PAGE)
  }
  useEffect(() => { load() }, [area, action, from, to])

  async function download() {
    const { data, error } = await query().limit(10000)
    if (error) return setErr(error.message)
    const url = URL.createObjectURL(new Blob([auditCsv((data as AuditRow[]) ?? [])], { type: 'text/csv' }))
    const a = document.createElement('a'); a.href = url; a.download = `change-log-${localIso(new Date())}.csv`; a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-lg font-semibold">Change log</h1>
        <p className="text-sm text-vs-mute">Every add, edit and delete, with who did it and when. Entries can't be edited or removed. Deleted items keep a full copy here, so they can be restored.</p>
      </div>
      <div className="card flex flex-wrap gap-3 items-end">
        <div><label className="label">Area</label>
          <select className="input" value={area} onChange={e => setArea(e.target.value)}>
            <option value="">All</option>{areas.map(a => <option key={a} value={a}>{AREA_LABELS[a]}</option>)}
          </select></div>
        <div><label className="label">Action</label>
          <select className="input" value={action} onChange={e => setAction(e.target.value)}>
            <option value="">All</option><option value="insert">Added</option><option value="update">Changed</option><option value="delete">Deleted</option>
          </select></div>
        <div><label className="label">Person</label>
          <input className="input" placeholder="email contains…" value={who} onChange={e => setWho(e.target.value)} onKeyDown={e => e.key === 'Enter' && load()} onBlur={() => load()} /></div>
        <div><label className="label">From</label><input className="input" type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
        <div><label className="label">To</label><input className="input" type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
        <button className="btn-sm ml-auto" onClick={download}>Download CSV</button>
      </div>
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <div className="card overflow-x-auto">
        {rows.length === 0 ? <p className="text-sm text-vs-mute">No changes match.</p> : (
          <table className="table">
            <thead><tr><th>When</th><th>Who</th><th>Area</th><th>Item</th><th>What changed</th></tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.id} className="align-top">
                <td className="whitespace-nowrap text-vs-mute">{fmtDateTime(r.at)}</td>
                <td className="whitespace-nowrap">{r.actor_email ?? <span className="text-vs-mute">system</span>}</td>
                <td className="whitespace-nowrap"><span className={ACTION_PILL[r.action]}>{AREA_LABELS[r.table_name] ?? r.table_name}</span></td>
                <td>{rowName(r)}</td>
                <td className="text-xs">{describe(r).map((l, i) => <div key={i}>{l}</div>)}</td>
              </tr>))}</tbody>
          </table>)}
        {more && <div className="pt-3"><button className="btn-sm" onClick={() => load(true)}>Load more</button></div>}
      </div>
    </div>
  )
}
