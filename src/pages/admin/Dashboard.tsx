import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../lib/auth'
import { fmtDate, fmtDateTime } from '../../lib/useStudentData'
import type { Company, CompanyActivity, CompanyContact, Position, PositionApplication } from '../../lib/types'
import { COMPANY_STAGE_LABELS, COMPANY_STAGE_PILL, followUpState, isOpenStage, localIso } from '../../lib/crm'
import { dataIssues, placementStats } from '../../lib/placementStats'
import { BarList, Columns } from '../../components/Bars'

const STATUS_LABELS: Record<PositionApplication['status'], string> = {
  applied: 'Applied', shortlisted: 'Shortlisted', offered: 'Offered', accepted: 'Placed (accepted)',
  rejected: 'Rejected', withdrawn: 'Withdrawn',
}

function csv(rows: (string | number)[][]) {
  return rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
}

export default function Dashboard() {
  const { staff } = useAuth()
  const [companies, setCompanies] = useState<Company[]>([])
  const [positions, setPositions] = useState<Position[]>([])
  const [apps, setApps] = useState<PositionApplication[]>([])
  const [acts, setActs] = useState<CompanyActivity[]>([])
  const [poolSize, setPoolSize] = useState(0)
  const [contacts, setContacts] = useState<Pick<CompanyContact, 'company_id' | 'name' | 'email' | 'phone'>[]>([])
  const [openIssue, setOpenIssue] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const today = new Date()

  useEffect(() => {
    const since = new Date(today.getFullYear(), today.getMonth() - 5, 1).toISOString()
    Promise.all([
      supabase.from('ip_companies').select('*').order('next_follow_up', { ascending: true, nullsFirst: false }),
      supabase.from('ip_positions').select('*'),
      supabase.from('ip_position_applications').select('*'),
      supabase.from('ip_company_activities').select('*').gte('created_at', since).order('created_at', { ascending: false }),
      supabase.from('ip_applications').select('id', { count: 'exact', head: true }).eq('stage', 'pool').gte('pool_until', localIso(today)),
      supabase.from('ip_company_contacts').select('company_id, name, email, phone'),
    ]).then(([c, p, a, k, pool, ks]) => {
      setContacts((ks.data as typeof contacts) ?? [])
      const e = [c, p, a, k].find(r => r.error)?.error
      if (e) setErr(e.message)
      setCompanies((c.data as Company[]) ?? []); setPositions((p.data as Position[]) ?? [])
      setApps((a.data as PositionApplication[]) ?? []); setActs((k.data as CompanyActivity[]) ?? [])
      setPoolSize(pool.count ?? 0); setLoaded(true)
    })
  }, [])

  const s = useMemo(() => placementStats({ companies, positions, apps, activities: acts, poolSize, today }), [companies, positions, apps, acts, poolSize])
  const issues = useMemo(() => dataIssues({ companies, contacts, positions, apps, today }), [companies, contacts, positions, apps])
  const companyName = (id: string) => companies.find(c => c.id === id)?.name ?? '—'
  const posById = new Map(positions.map(p => [p.id, p]))
  const tasks = companies.filter(c => isOpenStage(c.stage) && ['overdue', 'today'].includes(followUpState(c.next_follow_up, today) ?? ''))
  const upcoming = companies.filter(c => isOpenStage(c.stage) && followUpState(c.next_follow_up, today) === 'soon')
  const placed = apps.filter(a => a.status === 'accepted')
    .sort((a, b) => (b.status_changed_at ?? b.created_at).localeCompare(a.status_changed_at ?? a.created_at))

  function downloadReport() {
    const rows: (string | number)[][] = [['Company', 'Role', 'Student email', 'Status', 'Applied on', 'Status changed on']]
    for (const a of apps) {
      const p = posById.get(a.position_id)
      rows.push([p?.company ?? '', p?.role ?? '', a.email, a.status, a.created_at.slice(0, 10), (a.status_changed_at ?? '').slice(0, 10)])
    }
    const url = URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv' }))
    const el = document.createElement('a'); el.href = url; el.download = `placements-${localIso(today)}.csv`; el.click()
    URL.revokeObjectURL(url)
  }

  const scope = staff.super || staff.coordinator ? 'All colleges' : staff.admin_campus
  const Stat = ({ n, label, to }: { n: number | string; label: string; to?: string }) => {
    const body = <><div className="text-2xl font-semibold tabular-nums text-white">{n}</div><div className="text-xs text-white/75">{label}</div></>
    return to ? <Link to={to} className="block rounded-lg bg-white/10 hover:bg-white/15 px-3 py-2">{body}</Link>
      : <div className="rounded-lg bg-white/10 px-3 py-2">{body}</div>
  }

  return (
    <div className="space-y-6">
      {err && <p className="text-sm text-rose-300">{err}</p>}

      <section className="rounded-xl p-5 bg-gradient-to-br from-mirai-blue to-mirai-teal space-y-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-xl font-semibold text-white">Placement analytics</h1>
          <span className="text-sm text-white/80">{scope}</span>
          <span className="ml-auto text-sm text-white/90">
            Success rate <b className="text-white text-lg tabular-nums">{s.successRate == null ? '—' : `${s.successRate}%`}</b>
            <span className="text-white/70"> (placed ÷ students who applied)</span>
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2">
          <Stat n={s.companies} label="Companies" to="/admin/companies" />
          <Stat n={s.activeCompanies} label="In conversation" to="/admin/companies" />
          <Stat n={`${s.openPositions}/${s.positions}`} label="Open / all positions" to="/admin/positions" />
          <Stat n={s.poolSize} label="In talent pool" />
          <Stat n={s.candidates} label="Students applied" to="/admin/positions" />
          <Stat n={s.shortlisted} label="Shortlisted" />
          <Stat n={s.offered} label="Got an offer" />
          <Stat n={s.placed} label="Placed" />
          <Stat n={s.rejected} label="Rejections" />
          <Stat n={s.overdue + s.dueToday} label="Follow-ups due" to="/admin/companies" />
        </div>
      </section>

      {loaded && (
        <section className={`card space-y-2 ${issues.length ? 'border-amber-500/40' : ''}`}>
          <div className="flex items-baseline gap-2">
            <h2 className="font-semibold">Data to fix</h2>
            <span className="text-xs text-vs-mute">{issues.length ? 'Keep records complete so follow-ups and reports stay right.' : 'All records look complete.'}</span>
          </div>
          {issues.map(x => (
            <div key={x.key} className="text-sm">
              <button className="flex items-center gap-2 w-full text-left" onClick={() => setOpenIssue(openIssue === x.key ? null : x.key)}>
                <span className="pill-warn tabular-nums">{x.items.length}</span>
                <span>{x.label}</span>
                <span className="text-xs text-vs-mute ml-auto">{openIssue === x.key ? 'Hide' : 'Show'}</span>
              </button>
              {openIssue === x.key && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 pl-9 pt-1 text-xs">
                  {x.items.slice(0, 30).map(it => <Link key={it.id} className="underline" to={it.link}>{it.name}</Link>)}
                  {x.items.length > 30 && <span className="text-vs-mute">+{x.items.length - 30} more</span>}
                </div>)}
            </div>))}
        </section>)}

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="card space-y-2">
          <div className="flex items-baseline gap-2">
            <h2 className="font-semibold">Tasks</h2>
            <span className="text-xs text-vs-mute">{s.overdue} overdue · {s.dueToday} today · {upcoming.length} this week</span>
          </div>
          {loaded && tasks.length === 0 && <p className="text-sm text-vs-mute">No follow-ups due. Nice.</p>}
          {tasks.map(c => {
            const st = followUpState(c.next_follow_up, today)
            return (
              <div key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                <span className={st === 'overdue' ? 'pill-bad' : 'pill-warn'}>{st === 'overdue' ? `Overdue · ${fmtDate(c.next_follow_up)}` : 'Today'}</span>
                <Link className="underline" to={`/admin/companies/${c.id}`}>{c.name}</Link>
                <span className={COMPANY_STAGE_PILL[c.stage]}>{COMPANY_STAGE_LABELS[c.stage]}</span>
                <span className="text-xs text-vs-mute ml-auto">{c.owner_email}</span>
              </div>)
          })}
        </section>

        <section className="card space-y-2">
          <h2 className="font-semibold">Recent calls and emails</h2>
          {loaded && acts.length === 0 && <p className="text-sm text-vs-mute">Nothing logged in the last 6 months.</p>}
          {acts.slice(0, 7).map(a => (
            <div key={a.id} className="text-sm flex flex-wrap items-center gap-2">
              <Link className="underline" to={`/admin/companies/${a.company_id}`}>{companyName(a.company_id)}</Link>
              <span className="text-vs-mute">{a.kind}</span>
              {a.outcome && <span className={COMPANY_STAGE_PILL[a.outcome]}>→ {COMPANY_STAGE_LABELS[a.outcome]}</span>}
              <span className="text-xs text-vs-mute ml-auto">{fmtDateTime(a.created_at)}</span>
              {a.note && <p className="w-full text-xs text-vs-mute truncate">{a.note}</p>}
            </div>))}
        </section>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <section className="card space-y-3">
          <h2 className="font-semibold">Companies by stage</h2>
          <BarList unit="companies" data={s.byStage.map(b => ({ label: COMPANY_STAGE_LABELS[b.key], value: b.n }))} />
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Applications by status</h2>
          <BarList unit="applications" data={s.byStatus.map(b => ({ label: STATUS_LABELS[b.key], value: b.n }))} />
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Students placed per month</h2>
          <Columns unit="placed" data={s.months.map(m => ({ label: m.label, value: m.placed }))} />
        </section>
        <section className="card space-y-3">
          <h2 className="font-semibold">Calls, emails and meetings logged per month</h2>
          <Columns unit="interactions" data={s.months.map(m => ({ label: m.label, value: m.interactions }))} />
        </section>
      </div>

      <section className="card space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="font-semibold">Placed students ({placed.length})</h2>
          <button className="btn-sm ml-auto" onClick={downloadReport} disabled={!apps.length}>Download report (CSV)</button>
        </div>
        {placed.length === 0 ? <p className="text-sm text-vs-mute">No placements yet.</p> : (
          <table className="table">
            <thead><tr><th>Student</th><th>Company</th><th>Role</th><th>Accepted</th></tr></thead>
            <tbody>{placed.slice(0, 20).map(a => {
              const p = posById.get(a.position_id)
              return (
                <tr key={a.id}><td>{a.email}</td>
                  <td>{p?.company_id ? <Link className="underline" to={`/admin/companies/${p.company_id}`}>{p.company}</Link> : p?.company}</td>
                  <td>{p?.role}</td><td>{fmtDate(a.status_changed_at ?? a.created_at)}</td></tr>)
            })}</tbody>
          </table>)}
      </section>
    </div>
  )
}
