import { FormEvent, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { useStudentData, fmtDate } from '../../lib/useStudentData'
import { EXCEPTION_LABELS, type ExceptionKind } from '../../lib/types'
import { POLICY } from '../../lib/policy'

export default function Exceptions() {
  const { profile, exceptions, reload, loading } = useStudentData()
  const [kind, setKind] = useState<ExceptionKind>('gsoc')
  const [detail, setDetail] = useState('')
  const [url, setUrl] = useState('')
  const [date, setDate] = useState('')
  const [err, setErr] = useState<string | null>(null)

  if (loading) return <p className="text-vs-mute">Loading…</p>

  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { error } = await supabase.from('ip_exceptions').insert({
      email: profile!.email.toLowerCase(), kind, detail: detail.trim(), certificate_url: url.trim(), certificate_date: date,
    })
    if (error) return setErr(error.message)
    setDetail(''); setUrl(''); setDate(''); reload()
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <section className="card space-y-3">
        <h1 className="text-lg font-semibold">Submit an exception</h1>
        <p className="text-sm text-vs-mute">
          An approved exception lets you skip the form rules (integrity, conduct, attendance, academics, backlogs) <b>one time</b>.
          You still need to be in second year or above and pass both tests and interviews. The certificate must be dated within the last {POLICY.exceptionCertMaxAgeMonths} months.
        </p>
        <form onSubmit={submit} className="grid sm:grid-cols-2 gap-3">
          <div><label className="label">Type</label>
            <select className="input" value={kind} onChange={e => setKind(e.target.value as ExceptionKind)}>
              {Object.entries(EXCEPTION_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></div>
          <div><label className="label">Organisation / hackathon name</label><input className="input" value={detail} onChange={e => setDetail(e.target.value)} required /></div>
          <div><label className="label">Certificate link</label><input className="input" type="url" value={url} onChange={e => setUrl(e.target.value)} required placeholder="https://" /></div>
          <div><label className="label">Certificate date</label><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} required /></div>
          {err && <p className="text-sm text-rose-300 sm:col-span-2">{err}</p>}
          <div className="sm:col-span-2"><button className="btn">Submit for review</button></div>
        </form>
      </section>

      {exceptions.length > 0 && (
        <section className="card">
          <h2 className="font-semibold mb-2">Your submissions</h2>
          <table className="table">
            <thead><tr><th>Type</th><th>Certificate date</th><th>Status</th></tr></thead>
            <tbody>{exceptions.map(x => (
              <tr key={x.id}>
                <td>{EXCEPTION_LABELS[x.kind]}<div className="text-xs text-vs-mute">{x.detail}</div></td>
                <td>{fmtDate(x.certificate_date)}</td>
                <td>{x.used_at ? <span className="pill-mute">Used</span>
                  : x.status === 'approved' ? <span className="pill-ok">Approved</span>
                  : x.status === 'rejected' ? <span className="pill-bad" title={x.review_note}>Rejected</span>
                  : <span className="pill-warn">Pending</span>}
                  {x.review_note && <div className="text-xs text-vs-mute mt-1">{x.review_note}</div>}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
    </div>
  )
}
