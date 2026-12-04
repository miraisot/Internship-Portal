import { useEffect, useState } from 'react'
import { fetchAll, safeHref, supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { useAdminCampus } from '../../lib/adminCampus'
import { fmtDate } from '../../lib/useStudentData'
import { EXCEPTION_LABELS, type ExceptionClaim } from '../../lib/types'
import { addMonths, isoDate } from '../../lib/eligibility'
import { POLICY } from '../../lib/policy'

export default function AdminExceptions() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<ExceptionClaim[]>([])
  const [notes, setNotes] = useState<Record<string, string>>({})
  const [filter, setFilter] = useState<'pending' | 'all'>('pending')
  const { studentInView } = useAdminCampus()
  const [campusOf, setCampusOf] = useState<Map<string, string | null>>(new Map())
  useEffect(() => {
    fetchAll<{ email: string; campus: string | null }>((a, b) => supabase.from('ip_student_records').select('email, campus').range(a, b))
      .then(rs => setCampusOf(new Map(rs.map(r => [r.email.toLowerCase(), r.campus])))).catch(() => {})
  }, [])
  const shown = rows.filter(x => studentInView(campusOf.get(x.email.toLowerCase())))

  async function load() {
    let qy = supabase.from('ip_exceptions').select('*').order('created_at', { ascending: false })
    if (filter === 'pending') qy = qy.eq('status', 'pending')
    const { data } = await qy
    setRows((data as ExceptionClaim[]) ?? [])
  }
  useEffect(() => { load() }, [filter]) // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(id: string, status: 'approved' | 'rejected') {
    await supabase.from('ip_exceptions').update({ status, review_note: notes[id] ?? '', reviewed_by: profile!.id, reviewed_at: new Date().toISOString() }).eq('id', id)
    load()
  }

  const cutoff = isoDate(addMonths(new Date(), -POLICY.exceptionCertMaxAgeMonths))
  return (
    <div className="card space-y-3">
      <div className="flex items-center gap-2">
        <h1 className="text-lg font-semibold">Exception claims</h1>
        <select className="input max-w-[10rem] ml-auto" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="pending">Pending</option><option value="all">All</option>
        </select>
      </div>
      <p className="text-xs text-vs-mute">Check the certificate, and for maintainer and hackathon claims, that the organisation or hackathon is on the committee's approved list.</p>
      {shown.length === 0 && <p className="text-sm text-vs-mute">Nothing here.</p>}
      <div className="overflow-auto">
        <table className="table min-w-[800px]">
          <thead><tr><th>Student</th><th>Claim</th><th>Certificate</th><th>Decision</th></tr></thead>
          <tbody>{shown.map(x => (
            <tr key={x.id}>
              <td>{x.email}<div className="text-xs text-vs-mute">{fmtDate(x.created_at)}</div></td>
              <td>{EXCEPTION_LABELS[x.kind]}<div className="text-xs text-vs-mute">{x.detail}</div></td>
              <td><a className="text-vs-accent" href={safeHref(x.certificate_url)} target="_blank" rel="noreferrer">Open</a>
                <div className={`text-xs ${x.certificate_date < cutoff ? 'text-rose-300' : 'text-vs-mute'}`}>{fmtDate(x.certificate_date)}{x.certificate_date < cutoff ? ' · older than 6 months' : ''}</div></td>
              <td>{x.status === 'pending' ? (
                <div className="flex flex-wrap gap-2 items-center">
                  <input className="input max-w-[12rem]" placeholder="Note (optional)" value={notes[x.id] ?? ''} onChange={e => setNotes({ ...notes, [x.id]: e.target.value })} />
                  <button className="btn-sm" onClick={() => decide(x.id, 'approved')}>Approve</button>
                  <button className="btn-sm" onClick={() => decide(x.id, 'rejected')}>Reject</button>
                </div>
              ) : <span className={x.status === 'approved' ? 'pill-ok' : 'pill-bad'}>{x.status}{x.used_at ? ' · used' : ''}</span>}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </div>
  )
}
