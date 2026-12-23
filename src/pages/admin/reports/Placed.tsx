import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUrlFilters } from '../../../lib/useUrlFilters'
import { useAdminCampus } from '../../../lib/adminCampus'
import { usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import { OUTCOME_LABEL, packageOf, placedOf, placedTable, scoped } from '../../../lib/reports'
import { Icon } from '../../../components/icons'
import { PageHeader, StatCard } from '../../../components/ui'
import { exportReport } from './exportReport'

type Show = '' | 'joined' | 'selected'

/** Students with an offer: Joined (offer accepted) and Selected (offer made), for the college in the top bar. */
export default function Placed() {
  const scope = useAdminCampus()
  const { campus, allLabel } = scope
  const { d, error } = usePlacementData()
  const [q, setQ] = useState('')
  const url = useUrlFilters()
  const show: Show = url.pick('show', { joined: 1, selected: 1 })
  const [company, setCompany] = useState('')
  const [batch, setBatch] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const s = useMemo(() => (d ? scoped(d, scope) : null), [d, scope])
  const placed = useMemo(() => (s ? placedOf(s.applicants) : []), [s])
  const companies = useMemo(() => [...new Set(placed.map(a => a.position.company.trim()))].sort(), [placed])
  const batches = useMemo(() => [...new Set(placed.map(a => a.record?.batch ?? '').filter(Boolean))].sort(), [placed])
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return placed
      .filter(a => !show || a.outcome === show)
      .filter(a => !company || a.position.company.trim() === company)
      .filter(a => !batch || a.record?.batch === batch)
      .filter(a => !needle || [a.record?.name ?? '', a.app.email, a.record?.uid ?? '', a.position.company, a.position.role, a.record?.branch ?? '']
        .some(v => v.toLowerCase().includes(needle)))
  }, [placed, show, company, batch, q])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d || !s) return <p className="text-vs-mute">Loading…</p>

  const students = (o?: Show) => new Set(placed.filter(a => !o || a.outcome === o).map(a => a.app.email.toLowerCase())).size
  const filtered = rows.length !== placed.length
  async function exportCsv() {
    setBusy(true)
    setErr(await exportReport('placed-candidates', filtered ? 'Placed candidates (filtered)' : 'Placed candidates', campus || allLabel, placedTable(rows)))
    setBusy(false)
  }

  return (
    <div>
      <PageHeader title="Placed candidates" icon="award" sub={`${campus || allLabel} · offers made and accepted`}>
        <button className="btn inline-flex items-center gap-1.5" onClick={exportCsv} disabled={busy || !rows.length}>
          <Icon name="file" />{busy ? 'Exporting…' : `Export CSV${filtered ? ` (${rows.length})` : ''}`}
        </button>
      </PageHeader>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-5">
        <StatCard icon="users" tone="ok" label="Students with an offer" value={students()} />
        <StatCard icon="check" tone="ok" label="Joined" value={students('joined')} sub="offer accepted" />
        <StatCard icon="award" label="Selected" value={students('selected')} sub="offer made, not yet accepted" />
        <StatCard icon="building" label="Companies" value={companies.length} />
      </div>

      <section className="card">
        <div className="flex flex-wrap gap-3 mb-4 items-center">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-vs-mute" />
            <input className="input !pl-9" placeholder="Search name, email, UID, company…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <select className="input !w-auto" value={show} onChange={e => url.set('show', e.target.value)} aria-label="Status">
            <option value="">Joined and selected</option><option value="joined">Joined</option><option value="selected">Selected</option>
          </select>
          <select className="input !w-auto" value={company} onChange={e => setCompany(e.target.value)} aria-label="Company">
            <option value="">Every company</option>{companies.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="input !w-auto" value={batch} onChange={e => setBatch(e.target.value)} aria-label="Batch">
            <option value="">Every batch</option>{batches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        {err && <p className="text-sm text-rose-300 mb-3">{err}</p>}

        {rows.length === 0 ? (
          <p className="text-sm text-vs-mute py-8 text-center">{placed.length ? 'No candidates match these filters.' : 'No offers yet. Mark an applicant “offered” or “accepted” on its drive page.'}</p>
        ) : (
          <div className="overflow-auto">
            <table className="table min-w-[900px]">
              <thead><tr><th>Student</th><th>College</th><th>Batch / branch</th><th>Company</th><th>Package</th><th>Status</th><th>Drive date</th></tr></thead>
              <tbody>{rows.map(({ app, position: p, record: r, outcome }) => (
                <tr key={app.id} className="hover:bg-vs-panel/40">
                  <td><div className="font-medium">{r?.name || app.email}</div>
                    <div className="text-xs text-vs-mute">{[app.email.toLowerCase(), r?.uid].filter(Boolean).join(' · ')}</div></td>
                  <td className="whitespace-nowrap">{r?.campus ?? <span className="text-vs-mute">—</span>}</td>
                  <td>{r?.batch || '—'}<div className="text-xs text-vs-mute">{r?.branch || ''}</div></td>
                  <td><Link to={`/admin/drives/${p.id}`} className="font-medium hover:text-vs-accent">{p.company}</Link>
                    <div className="text-xs text-vs-mute">{p.role}</div></td>
                  <td className="whitespace-nowrap">{packageOf(p) || <span className="text-vs-mute">—</span>}</td>
                  <td><span className={outcome === 'joined' ? 'pill-ok' : 'pill-info'}>{OUTCOME_LABEL[outcome]}</span></td>
                  <td className="whitespace-nowrap">{p.interview_date ? fmtDate(p.interview_date) : <span className="text-vs-mute">—</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
