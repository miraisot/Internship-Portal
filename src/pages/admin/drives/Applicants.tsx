import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUrlFilters } from '../../../lib/useUrlFilters'
import { useAdminCampus } from '../../../lib/adminCampus'
import { usePlacementData } from '../../../lib/placementData'
import { fmtDate } from '../../../lib/useStudentData'
import { pipelineTable, scoped } from '../../../lib/reports'
import { stepCounts, stepFinder, stepLabel, type Step } from '../../../lib/applicants'
import { ROUND_KIND_LABELS, ROUND_RESULT_LABELS } from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { PageHeader } from '../../../components/ui'
import { exportReport } from '../reports/exportReport'

const pillOf = (s: Step) => (s === 'joined' || s === 'selected' || s === 'offer' ? 'pill-ok' : s === 'rejected' ? 'pill-bad' : s === 'other' ? 'pill-mute' : 'pill-info')
const PAGE = 100

/** Every student in every company drive, and where each one stands. Results are changed on the drive's own page. */
export default function Applicants() {
  const scope = useAdminCampus()
  const { campus, allLabel } = scope
  const { d, error } = usePlacementData()
  const url = useUrlFilters()
  const [q, setQ] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [err, setErr] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const s = useMemo(() => (d ? scoped(d, scope) : null), [d, scope])
  const { stepOf, roundsOf } = useMemo(() => stepFinder(d?.rounds ?? [], d?.results ?? []), [d])
  const all = useMemo(() => (s?.applicants ?? []).map(a => ({ ...a, step: stepOf(a) }))
    .sort((a, b) => b.app.created_at.localeCompare(a.app.created_at)), [s, stepOf])
  const batches = useMemo(() => [...new Set(all.map(a => a.record?.batch?.trim() ?? '').filter(Boolean))].sort(), [all])

  // A drive or batch that isn't in the college now in view is ignored, not shown as an empty list
  const drive = s?.positions.some(p => p.id === url.text('drive')) ? url.text('drive') : ''
  const batch = batches.includes(url.text('batch')) ? url.text('batch') : ''

  // The counts follow the drive, batch and search filters; the status filter then picks from them
  const inFilter = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return all
      .filter(a => !drive || a.position.id === drive)
      .filter(a => !batch || a.record?.batch?.trim() === batch)
      .filter(a => !needle || [a.record?.name, a.app.email, a.record?.uid, a.position.company, a.position.role].some(v => (v ?? '').toLowerCase().includes(needle)))
  }, [all, drive, batch, q])
  const counts = stepCounts(inFilter.map(a => a.step))
  // Likewise a round nobody is waiting for (e.g. after switching drive)
  const wanted = url.text('status')
  const status = wanted === 'process' || counts.some(c => c.step === wanted) ? wanted : ''
  const rows = inFilter.filter(a => !status || (status === 'process' ? a.outcome === 'process' : a.step === status))

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d || !s) return <p className="text-vs-mute">Loading…</p>

  const students = new Set(inFilter.map(a => a.app.email.toLowerCase())).size
  const filtered = rows.length !== all.length
  const filter = (key: string, value: string) => { setLimit(PAGE); url.set(key, value) }
  async function exportCsv() {
    setBusy(true)
    setErr(await exportReport('applicants', filtered ? 'Applicants (filtered)' : 'Applicants', campus || allLabel, pipelineTable(rows, d!.rounds, d!.results)))
    setBusy(false)
  }
  const tile = (key: string, label: string, n: number) => (
    <button key={key || 'all'} type="button" aria-pressed={status === key} onClick={() => filter('status', status === key ? '' : key)}
      className={`tile-link text-left ${status === key ? '!border-vs-accent bg-vs-accent/10' : ''}`}>
      <span className="block text-xs text-vs-mute">{label}</span>
      <span className="block text-xl font-semibold leading-snug">{n}</span>
    </button>
  )

  return (
    <div>
      <PageHeader title="Applicants" icon="users" sub={`${campus || allLabel} · ${inFilter.length} application${inFilter.length === 1 ? '' : 's'} from ${students} student${students === 1 ? '' : 's'}`}>
        <button className="btn inline-flex items-center gap-1.5" onClick={exportCsv} disabled={busy || !rows.length}>
          <Icon name="file" />{busy ? 'Exporting…' : `Export CSV${filtered ? ` (${rows.length})` : ''}`}
        </button>
      </PageHeader>

      <div className="card mb-5">
        <h2 className="font-semibold">Where they stand</h2>
        <p className="text-xs text-vs-mute mt-0.5 mb-4">Choose one to list only those applicants</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {tile('', 'All applicants', inFilter.length)}
          {tile('process', 'All in process', inFilter.filter(a => a.outcome === 'process').length)}
          {counts.map(c => tile(c.step, stepLabel(c.step), c.n))}
        </div>
      </div>

      <section className="card">
        <div className="flex flex-wrap gap-3 mb-4 items-center">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-vs-mute" />
            <input className="input !pl-9" placeholder="Search name, email, UID, company…" value={q} onChange={e => { setLimit(PAGE); setQ(e.target.value) }} />
          </div>
          <select className="input !w-auto max-w-full" value={drive} onChange={e => filter('drive', e.target.value)} aria-label="Drive">
            <option value="">Every drive</option>{s.positions.map(p => <option key={p.id} value={p.id}>{p.company} · {p.role}</option>)}
          </select>
          <select className="input !w-auto" value={batch} onChange={e => filter('batch', e.target.value)} aria-label="Batch">
            <option value="">Every batch</option>{batches.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </div>
        {err && <p className="text-sm text-rose-300 mb-3">{err}</p>}

        {rows.length === 0 ? (
          <p className="text-sm text-vs-mute py-8 text-center">{all.length ? 'No applicants match these filters.' : 'No applicants yet. Students appear here once they apply to a drive.'}</p>
        ) : (
          <div className="overflow-auto">
            <table className="table min-w-[900px]">
              <thead><tr><th>Student</th><th>College / batch</th><th>Drive</th><th>Status</th><th>Round results</th><th>Applied on</th></tr></thead>
              <tbody>{rows.slice(0, limit).map(a => {
                const { app, position: p, record: r, step } = a
                // Once a student is decided, rounds without a result are not "awaiting" anything
                const results = roundsOf(a).map((x, i) => ({ ...x, n: i + 1 })).filter(x => a.outcome === 'process' || x.result !== 'pending')
                return (
                  <tr key={app.id} className="hover:bg-vs-panel/40">
                    <td><div className="font-medium">{r?.name || app.email}</div>
                      <div className="text-xs text-vs-mute">{[app.email.toLowerCase(), r?.uid, r?.cgpa != null && `CGPA ${r.cgpa}`].filter(Boolean).join(' · ')}</div></td>
                    <td className="whitespace-nowrap">{r?.campus ?? '—'}<div className="text-xs text-vs-mute">{r?.batch || ''}</div></td>
                    <td><Link to={`/admin/drives/${p.id}`} className="font-medium hover:text-vs-accent">{p.company}</Link>
                      <div className="text-xs text-vs-mute">{p.role}</div></td>
                    <td><span className={pillOf(step)}>{a.status}</span><div className="text-xs text-vs-mute mt-1">{a.where}</div></td>
                    <td className="text-xs">{results.map(({ round, result, n }) => (
                      <div key={round.id} title={round.name || ROUND_KIND_LABELS[round.kind]}><span className="text-vs-mute">R{n}</span> {ROUND_RESULT_LABELS[result]}</div>
                    ))}{results.length === 0 && <span className="text-vs-mute">—</span>}</td>
                    <td className="whitespace-nowrap">{fmtDate(app.created_at)}</td>
                  </tr>
                )
              })}</tbody>
            </table>
          </div>
        )}
        {rows.length > limit && <button className="btn-ghost mt-4" onClick={() => setLimit(limit + PAGE)}>Show more ({rows.length - limit} left)</button>}
        {rows.length > 0 && <p className="text-xs text-vs-mute mt-4">To change a round result or status, open the drive. A student who applied to several drives is listed once per drive.</p>}
      </section>
    </div>
  )
}
