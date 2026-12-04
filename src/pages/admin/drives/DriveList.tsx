import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../lib/auth'
import { useAdminCampus } from '../../../lib/adminCampus'
import { usePlacementData } from '../../../lib/placementData'
import { driveProgress, outcomeOf } from '../../../lib/pipeline'
import { fmtDate } from '../../../lib/useStudentData'
import { DRIVE_MODE_LABELS, DRIVE_STAGE_LABELS, type DriveStage } from '../../../lib/types'
import { Icon } from '../../../components/icons'
import { PageHeader, SchemaNotice } from '../../../components/ui'
import { StagePill, campusLabel, useCanEditDrive } from './shared'

/** Company drives for the college picked in the top bar. */
export default function DriveList() {
  const { canEditPipeline } = useAuth()
  const { campus, openTo, studentInView, allLabel } = useAdminCampus()
  const { d, error, newSchemaMissing, campusOf } = usePlacementData()
  const canEdit = useCanEditDrive()
  const [q, setQ] = useState('')
  const [stage, setStage] = useState<DriveStage | ''>('')
  const [hiring, setHiring] = useState<'' | 'active' | 'closed'>('')

  const rows = useMemo(() => {
    if (!d) return []
    const needle = q.trim().toLowerCase()
    return d.positions
      .filter(p => openTo(p.campuses))
      .filter(p => !stage || (p.drive_stage ?? 'planned') === stage)
      .filter(p => !hiring || p.hiring_status === hiring)
      .filter(p => !needle || [p.company, p.role, p.technology, p.coordinator, p.location].some(v => (v ?? '').toLowerCase().includes(needle)))
      .map(p => {
        const apps = d.apps.filter(a => a.position_id === p.id && studentInView(campusOf.get(a.email.toLowerCase())))
        const out = apps.map(a => outcomeOf(driveProgress(p, a, d.rounds, d.results)))
        return { p, n: apps.length, selected: out.filter(o => o === 'selected').length, joined: out.filter(o => o === 'joined').length }
      })
  }, [d, q, stage, hiring, openTo, studentInView, campusOf])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>

  return (
    <div>
      {newSchemaMissing && <SchemaNotice />}
      <PageHeader title="Drive Details" icon="briefcase" sub={`${rows.length} drives · ${campus || allLabel}`}>
        {canEditPipeline && <Link to="/admin/drives/new" className="btn inline-flex items-center gap-1.5"><Icon name="plus" />Create drive</Link>}
      </PageHeader>

      <section className="card">
        <div className="flex flex-wrap gap-3 mb-4">
          <div className="relative flex-1 min-w-[14rem] max-w-md">
            <Icon name="search" className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-vs-mute" />
            <input className="input !pl-9" placeholder="Search company, profile, technology, coordinator…" value={q} onChange={e => setQ(e.target.value)} />
          </div>
          <select className="input !w-auto" value={stage} onChange={e => setStage(e.target.value as DriveStage | '')} aria-label="Drive stage">
            <option value="">Every stage</option>
            {Object.entries(DRIVE_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <select className="input !w-auto" value={hiring} onChange={e => setHiring(e.target.value as '' | 'active' | 'closed')} aria-label="Hiring">
            <option value="">Hiring or closed</option><option value="active">Hiring</option><option value="closed">Hiring closed</option>
          </select>
        </div>

        {rows.length === 0 ? (
          <p className="text-sm text-vs-mute py-6 text-center">{d.positions.length ? 'No drives match these filters.' : 'No drives yet.'}</p>
        ) : (
          <div className="overflow-auto">
            <table className="table min-w-[980px]">
              <thead><tr>
                <th>Company / profile</th><th>Interview date</th><th>Technology</th><th className="text-right">Openings</th>
                <th>Mode · location</th><th>Coordinator</th><th className="text-right">Candidates</th><th>Stage</th><th>Open to</th><th />
              </tr></thead>
              <tbody>{rows.map(({ p, n, selected, joined }) => (
                <tr key={p.id} className="hover:bg-vs-panel/40">
                  <td>
                    <Link to={`/admin/drives/${p.id}`} className="font-medium text-vs-text hover:text-vs-accent">{p.company}</Link>
                    <div className="text-xs text-vs-mute">{p.role}</div>
                  </td>
                  <td className="whitespace-nowrap">{p.interview_date ? fmtDate(p.interview_date) : <span className="text-vs-mute">—</span>}</td>
                  <td>{p.technology || <span className="text-vs-mute">—</span>}</td>
                  <td className="text-right tabular-nums">{p.openings ?? '—'}</td>
                  <td>{p.mode ? DRIVE_MODE_LABELS[p.mode] : '—'}<div className="text-xs text-vs-mute">{p.location || '—'}</div></td>
                  <td>{p.coordinator || <span className="text-vs-mute">—</span>}</td>
                  <td className="text-right tabular-nums">{n}<div className="text-xs text-vs-mute">{selected} sel · {joined} joined</div></td>
                  <td className="space-y-1">
                    <StagePill stage={p.drive_stage} />
                    {p.hiring_status === 'closed' && <div><span className="pill-bad">Hiring closed</span></div>}
                  </td>
                  <td className="text-xs">{campusLabel(p.campuses)}</td>
                  <td className="whitespace-nowrap text-right">
                    <Link to={`/admin/drives/${p.id}`} className="btn-sm inline-flex items-center gap-1"><Icon name="eye" className="w-3.5 h-3.5" />View</Link>
                    {canEdit(p) && <Link to={`/admin/drives/${p.id}/edit`} className="btn-sm inline-flex items-center gap-1 ml-1.5"><Icon name="edit" className="w-3.5 h-3.5" />Edit</Link>}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
