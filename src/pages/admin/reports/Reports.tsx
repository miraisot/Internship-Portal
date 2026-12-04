import { useMemo, useState } from 'react'
import { useAdminCampus } from '../../../lib/adminCampus'
import { todayIso, usePlacementData } from '../../../lib/placementData'
import {
  collegeTable, companyTable, driveSummaryTable, followUpsTable, leadsTable, pipelineTable, placedTable, scoped, type Table,
} from '../../../lib/reports'
import { CAMPUSES } from '../../../lib/types'
import { Icon, type IconName } from '../../../components/icons'
import { PageHeader, SchemaNotice } from '../../../components/ui'
import { exportReport } from './exportReport'

interface Report { key: string; title: string; about: string; icon: IconName; table: Table; needsLeads?: boolean }

/** CSV downloads for the college in the top bar. Every download is recorded in the audit log. */
export default function Reports() {
  const scope = useAdminCampus()
  const { campus } = scope
  const { d, error, newSchemaMissing } = usePlacementData()
  const [busy, setBusy] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ key: string; text: string; bad: boolean } | null>(null)
  const today = todayIso()

  const reports = useMemo<Report[]>(() => {
    if (!d) return []
    const s = scoped(d, scope)
    return [
      { key: 'placed-candidates', icon: 'award', title: 'Placed candidates', about: 'Students with an offer: joined (accepted) and selected (offered), with company, role and package.',
        table: placedTable(s.applicants) },
      { key: 'drive-summary', icon: 'briefcase', title: 'Drive summary', about: 'One row per drive: stage, mode, date, openings, and applicants in process, selected, joined and rejected.',
        table: driveSummaryTable(s.positions, s.applicants) },
      { key: 'candidate-pipeline', icon: 'users', title: 'Candidate pipeline', about: 'Every applicant of every drive with their status and the result of each round.',
        table: pipelineTable(s.applicants, d.rounds, d.results) },
      { key: 'company-selections', icon: 'building', title: 'Company-wise selections', about: 'Drives, applicants, selected, joined and success rate per company.',
        table: companyTable(s.positions, s.applicants) },
      { key: 'college-summary', icon: 'chart', title: 'College summary', about: 'Students on record, students who applied and students with an offer, per college.',
        table: collegeTable(d, s.positions, s.applicants, campus ? [campus] : CAMPUSES) },
      { key: 'hr-leads', icon: 'phone', title: 'HR call details', about: 'All HR leads with contact, source, stage, follow-up date and remarks.',
        table: leadsTable(s.leads, today), needsLeads: true },
      { key: 'follow-ups-due', icon: 'alert', title: 'Follow-ups due', about: 'Open leads whose follow-up date is today or has passed, most late first.',
        table: followUpsTable(s.leads, today), needsLeads: true },
    ]
  }, [d, scope, campus, today])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!d) return <p className="text-vs-mute">Loading…</p>

  async function run(r: Report) {
    setBusy(r.key); setMsg(null)
    const err = await exportReport(r.key, r.title, campus, r.table)
    setMsg({ key: r.key, text: err ?? `Downloaded ${r.table.rows.length} row${r.table.rows.length === 1 ? '' : 's'}.`, bad: !!err })
    setBusy(null)
  }

  return (
    <div>
      <PageHeader title="Reports" icon="file" sub={`${campus || 'All colleges'} · CSV downloads (open in Excel or Google Sheets)`} />
      {newSchemaMissing && <SchemaNotice />}
      <p className="text-sm text-vs-mute mb-4 flex items-center gap-2">
        <Icon name="shield" className="w-4 h-4 shrink-0" />
        Reports follow the college filter at the top. Each download is recorded in the audit log. Student mobile numbers and addresses are never included.
      </p>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {reports.map(r => {
          const off = r.needsLeads && newSchemaMissing
          return (
            <section key={r.key} className="card flex flex-col">
              <div className="flex items-start gap-3">
                <span className="grid place-items-center w-10 h-10 rounded-xl bg-vs-accent/10 text-vs-accent shrink-0"><Icon name={r.icon} className="w-5 h-5" /></span>
                <div className="min-w-0">
                  <h2 className="font-semibold">{r.title}</h2>
                  <p className="text-sm text-vs-mute mt-0.5">{r.about}</p>
                </div>
              </div>
              <div className="mt-auto pt-4 flex items-center gap-3">
                <span className="text-xs text-vs-mute">{off ? 'Needs the database update' : `${r.table.rows.length} row${r.table.rows.length === 1 ? '' : 's'}`}</span>
                <button className="btn ml-auto inline-flex items-center gap-1.5" disabled={!!busy || off || !r.table.rows.length} onClick={() => run(r)}>
                  <Icon name="file" />{busy === r.key ? 'Exporting…' : 'Download CSV'}
                </button>
              </div>
              {msg?.key === r.key && <p className={`text-xs mt-2 ${msg.bad ? 'text-rose-300' : 'text-emerald-200'}`}>{msg.text}</p>}
            </section>
          )
        })}
      </div>
    </div>
  )
}
