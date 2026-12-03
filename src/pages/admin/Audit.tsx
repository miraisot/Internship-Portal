import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import CampusFilter from '../../components/CampusFilter'
import type { AuditEntry, Campus } from '../../lib/types'

const ENTITY_LABELS: Record<string, string> = {
  positions: 'Drive', rounds: 'Round', round_results: 'Round result', position_applications: 'Drive applicant',
  applications: 'Selection application', exceptions: 'Exception', documents: 'Document', marks: 'Marks',
  student_profiles: 'Personal info', campus_admins: 'Admin', assessment_scores: 'Assessment marks',
}
const PAGE = 100

function Changes({ e }: { e: AuditEntry }) {
  if (e.action === 'export') return <span>{String((e.changes as { summary?: string }).summary ?? '')}</span>
  if (e.action !== 'update') {
    const c = e.changes as Record<string, unknown>
    const keys = ['status', 'result', 'company', 'role', 'kind', 'term', 'title', 'stage', 'name'].filter(k => c[k] != null)
    return <span>{keys.map(k => `${k}: ${String(c[k])}`).join(' · ') || '—'}</span>
  }
  return (
    <span>{Object.entries(e.changes as Record<string, { from: unknown; to: unknown }>).map(([k, v]) => (
      <span key={k} className="mr-3"><b>{k}</b> {JSON.stringify(v.from)} → {JSON.stringify(v.to)}</span>
    ))}</span>
  )
}

/** Read-only log of every admin change to the pipeline and approvals, and every export. */
export default function Audit() {
  const { staff } = useAuth()
  const [rows, setRows] = useState<AuditEntry[]>([])
  const [entity, setEntity] = useState('')
  const [campus, setCampus] = useState<Campus | ''>('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(0)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    let qy = supabase.from('ip_audit_log').select('*').order('at', { ascending: false }).range(page * PAGE, page * PAGE + PAGE - 1)
    if (entity) qy = qy.eq('entity', entity)
    if (campus) qy = qy.ilike('campus', `%${campus}%`)
    if (q.trim()) qy = qy.or(`actor_email.ilike.%${q.trim()}%,student_email.ilike.%${q.trim()}%`)
    qy.then(({ data, error }) => { setErr(error?.message ?? null); setRows((data as AuditEntry[]) ?? []) })
  }, [entity, campus, q, page])

  return (
    <div className="card space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="text-lg font-semibold mr-auto">Audit log</h1>
        <input className="input max-w-xs" placeholder="Admin or student email" value={q} onChange={e => { setQ(e.target.value.replace(/[,()]/g, '')); setPage(0) }} />
        <select className="input max-w-[12rem]" value={entity} onChange={e => { setEntity(e.target.value); setPage(0) }}>
          <option value="">Everything</option>{Object.entries(ENTITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {staff.super && <CampusFilter value={campus} onChange={v => { setCampus(v); setPage(0) }} />}
      </div>
      <p className="text-xs text-vs-mute">Every change an admin makes to the hiring pipeline, approvals and admin roles, and every export. Entries can't be edited or deleted.</p>
      {err && <p className="text-sm text-rose-300">{err}</p>}
      <div className="overflow-auto"><table className="table min-w-[900px]">
        <thead><tr><th>When</th><th>Admin</th><th>Action</th><th>Student</th><th>Change</th></tr></thead>
        <tbody>{rows.map(e => (
          <tr key={e.id}>
            <td className="whitespace-nowrap text-xs">{new Date(e.at).toLocaleString()}</td>
            <td className="text-xs">{e.actor_email ?? '—'}</td>
            <td><span className={e.action === 'delete' ? 'pill-bad' : e.action === 'export' ? 'pill-warn' : e.action === 'insert' ? 'pill-ok' : 'pill-info'}>{e.action}</span>
              <div className="text-xs text-vs-mute">{ENTITY_LABELS[e.entity] ?? e.entity}{e.campus ? ` · ${e.campus}` : ''}</div></td>
            <td className="text-xs">{e.student_email ?? '—'}</td>
            <td className="text-xs break-all"><Changes e={e} /></td>
          </tr>
        ))}</tbody>
      </table></div>
      {rows.length === 0 && <p className="text-sm text-vs-mute">No entries.</p>}
      <div className="flex gap-2 justify-end">
        <button className="btn-sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Newer</button>
        <button className="btn-sm" disabled={rows.length < PAGE} onClick={() => setPage(page + 1)}>Older</button>
      </div>
    </div>
  )
}
