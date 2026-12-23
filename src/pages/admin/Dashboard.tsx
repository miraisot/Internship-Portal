import { ReactNode, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAdminCampus } from '../../lib/adminCampus'
import { useAuth } from '../../lib/auth'
import { fetchAll, supabase } from '../../lib/supabase'
import { moveSection, readLayout, SECTIONS, toggleSection, type Layout, type SectionId } from '../../lib/dashboardLayout'
import { byCoordinator, leadsWithDrive, milestoneCounts, MILESTONE_LABELS, NO_COORDINATOR } from '../../lib/leadOverview'
import { canApplyToDrives, DRIVE_RULE } from '../../lib/eligibility'
import { groupStudents } from '../../lib/studentGroups'
import { isOpenLead } from '../../lib/tasks'
import { leadInView } from '../../lib/leads'
import { localIso, todayIso, usePlacementData } from '../../lib/placementData'
import { driveProgress, isHiringNow, outcomeOf } from '../../lib/pipeline'
import { fmtDate, fmtDateTime } from '../../lib/useStudentData'
import {
  DRIVE_MODE_LABELS, DRIVE_STAGE_LABELS, LEAD_STAGE_LABELS, ROUND_KIND_LABELS,
  type Campus, type DriveMode, type DriveStage, type LeadStage, type PositionApplication,
} from '../../lib/types'
import { BarLinks, ColumnChart, Legend, SegmentedBar, StackedRows, emptySplit, type SeriesKey } from '../../components/charts'
import { Icon } from '../../components/icons'
import { CountTile, SchemaNotice, StatCard } from '../../components/ui'

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 10000) / 100 : 0)
const share = (n: number, d: number) => `${d ? Math.round((n / d) * 100) : 0}%`
const keysOf = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[]

/** Where each outcome opens */
const OUTCOME_LINK: Partial<Record<SeriesKey, string>> = {
  selected: '/admin/placed?show=selected', joined: '/admin/placed?show=joined',
  rejected: '/admin/applicants?status=rejected', process: '/admin/applicants?status=process', other: '/admin/applicants?status=other',
}
/** These take the full width; the others sit two in a row on large screens. */
const WIDE: SectionId[] = ['headline', 'cards', 'colleges']

/** Emails with something waiting for an admin's decision (one entry per item); null while loading or if it can't be read. */
function usePending() {
  const [p, setP] = useState<{ documents: string[]; marks: string[]; exceptions: string[] } | null>(null)
  useEffect(() => {
    let live = true
    const emails = (rows: { email: string }[]) => rows.map(r => r.email.toLowerCase())
    Promise.all([
      fetchAll<{ email: string }>((a, b) => supabase.from('ip_documents').select('email').eq('status', 'pending').order('id').range(a, b)),
      fetchAll<{ email: string }>((a, b) => supabase.from('ip_marks').select('email').eq('status', 'pending').in('term', ['class10', 'class12']).order('email').order('term').range(a, b)),
      fetchAll<{ email: string }>((a, b) => supabase.from('ip_exceptions').select('email').eq('status', 'pending').order('id').range(a, b)),
    ]).then(([d, m, e]) => { if (live) setP({ documents: emails(d), marks: emails(m), exceptions: emails(e) }) }, () => {})
    return () => { live = false }
  }, [])
  return p
}

/** The admin's own choice of sections, remembered in this browser. */
function useLayout(userId: string) {
  const key = `ip-dashboard:${userId}`
  const [layout, setLayout] = useState<Layout>(() => { try { return readLayout(localStorage.getItem(key)) } catch { return readLayout(null) } })
  const save = (l: Layout | null) => {
    setLayout(l ?? readLayout(null))
    try { if (l) localStorage.setItem(key, JSON.stringify(l)); else localStorage.removeItem(key) } catch { /* private window: lasts until the page closes */ }
  }
  return [layout, save] as const
}

/** Placement dashboard for the college chosen in the top bar. Read-only; every number opens the list behind it. */
export default function Dashboard() {
  const { profile } = useAuth()
  const { campus, setCampus, inView, studentInView, fixed, allLabel, colleges: myColleges } = useAdminCampus()
  const { d, error, newSchemaMissing, campusOf } = usePlacementData()
  const pending = usePending()
  const [layout, saveLayout] = useLayout(profile?.id ?? '')
  const [customise, setCustomise] = useState(false)

  const m = useMemo(() => {
    if (!d) return null
    const posById = new Map(d.positions.map(p => [p.id, p]))
    const outcome = (a: PositionApplication) => {
      const p = posById.get(a.position_id)!
      return outcomeOf(driveProgress(p, a, d.rounds, d.results))
    }
    const scope = (c: Campus | '') => {
      const drives = d.positions.filter(p => !c || !p.campuses.length || p.campuses.includes(c))
      const ids = new Set(drives.map(p => p.id))
      const apps = d.apps.filter(a => ids.has(a.position_id) && (!c || !!fixed || campusOf.get(a.email.toLowerCase()) === c))
      const split = emptySplit()
      for (const a of apps) split[outcome(a)]++
      return { drives, apps, split }
    }
    const all = scope(campus)

    const now = new Date()
    const monthKey = (s: string) => s.slice(0, 7)
    const thisMonth = localIso(now).slice(0, 7)
    const monthApps = all.apps.filter(a => monthKey(localIso(new Date(a.created_at))) === thisMonth)
    const monthSplit = emptySplit()
    for (const a of monthApps) monthSplit[outcome(a)]++
    const months = Array.from({ length: 6 }, (_, i) => {
      const dt = new Date(now.getFullYear(), now.getMonth() - 5 + i, 1)
      const key = localIso(dt).slice(0, 7)
      const n = all.apps.filter(a => monthKey(localIso(new Date(a.created_at))) === key).length
      const label = dt.toLocaleDateString(undefined, { month: 'short' })
      return { label, value: n, hint: `${dt.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: ${n} candidates` }
    })

    const perDrive = all.drives.map(p => {
      const split = emptySplit()
      for (const a of all.apps.filter(x => x.position_id === p.id)) split[outcome(a)]++
      return { p, split, n: Object.values(split).reduce((x, y) => x + y, 0) }
    }).filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 8)

    const today = todayIso()
    const leads = d.leads.filter(l => leadInView(l, inView))
    const due = leads.filter(l => l.next_follow_up && l.next_follow_up <= today && isOpenLead(l))
      .sort((a, b) => a.next_follow_up!.localeCompare(b.next_follow_up!))
    const ids = new Set(all.drives.map(p => p.id))
    const events = [
      ...all.drives.filter(p => p.interview_date && p.interview_date >= today && p.drive_stage !== 'cancelled')
        .map(p => ({ id: `d${p.id}`, at: p.interview_date!, title: `${p.company} · ${p.role}`, sub: 'Interview day', to: `/admin/drives/${p.id}`, dateOnly: true })),
      ...d.rounds.filter(r => ids.has(r.position_id) && r.scheduled_at && r.scheduled_at >= now.toISOString())
        .map(r => { const p = posById.get(r.position_id)!; return { id: `r${r.id}`, at: r.scheduled_at!, title: `${p.company} · ${r.name || ROUND_KIND_LABELS[r.kind]}`, sub: `Round ${r.seq}`, to: `/admin/drives/${p.id}`, dateOnly: false } }),
    ].sort((a, b) => a.at.localeCompare(b.at))

    const colleges = !campus && myColleges.length > 1 ? myColleges.map(c => ({ c, ...scope(c) })) : []
    const withDrive = leadsWithDrive(d.positions)
    const mine = (email: string) => studentInView(campusOf.get(email.toLowerCase()))
    const cycle = d.cycleApps.filter(a => mine(a.email))
    const onRecord = groupStudents(d.records).filter(g => studentInView(g.merged.campus))
    const current = onRecord.filter(g => g.current)
    const students = {
      current: current.length,
      others: onRecord.length - current.length,
      eligible: current.filter(g => canApplyToDrives(g.merged)).length,
      selecting: cycle.filter(a => ['applied', 'test', 'interview'].includes(a.stage)).length,
      pool: cycle.filter(a => a.stage === 'pool' && (a.pool_until ?? '') >= today).length,
    }
    return {
      all, monthApps, monthSplit, months, perDrive, leads, due, events, colleges, students,
      milestones: milestoneCounts(leads, withDrive), coordinators: byCoordinator(leads, withDrive),
      waiting: (list: string[]) => list.filter(mine).length,
    }
  }, [d, campus, campusOf, inView, studentInView, fixed, myColleges])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!m) return <p className="text-vs-mute">Loading…</p>

  const s = m.all.split
  const candidates = m.all.apps.length
  const success = pct(s.selected + s.joined, candidates)
  const drives = m.all.drives
  const leadsAt = (x: LeadStage) => m.leads.filter(l => l.lead_stage === x).length
  const drivesAt = (x: DriveStage) => drives.filter(p => (p.drive_stage ?? 'planned') === x).length
  const drivesIn = (x: DriveMode) => drives.filter(p => p.mode === x).length
  const openings = drives.filter(isHiringNow).reduce((n, p) => n + (p.openings ?? 0), 0)
  const jd = m.milestones.find(x => x.milestone === 'jd')!.count
  const overdue = m.due.filter(l => l.next_follow_up! < todayIso()).length
  const waiting = (list: string[] | undefined) => (list ? m.waiting(list) : '—')
  const where = campus || allLabel

  const sections: Record<SectionId, ReactNode> = {
    headline: (
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-mirai-blue via-[#1f63d6] to-mirai-teal text-white p-6 sm:p-8 shadow-md">
        <div aria-hidden="true" className="absolute -right-16 -top-20 w-80 h-80 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute right-10 -bottom-24 w-56 h-56 rounded-full bg-white/10" />
        <div className="relative flex flex-wrap xl:flex-nowrap items-end gap-x-8 gap-y-6">
          <div>
            <h2 className="text-2xl font-semibold">Placement Analytics</h2>
            <p className="text-white/80 text-sm mt-1">{where} · company drives</p>
            <div className="mt-5">
              <div className="text-5xl font-semibold leading-none">{success}%</div>
              <div className="text-white/80 text-sm mt-2">Success rate <span className="text-white/60">(selected + joined, of all candidates)</span></div>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-1 gap-y-2 xl:shrink-0">
            {([
              ['Eligible students', m.students.eligible, '/admin/students?eligible=drive'], ['Not eligible', m.students.current - m.students.eligible, '/admin/students?eligible=drive-not'],
              ['Drives', drives.length, '/admin/drives'], ['Candidates applied', candidates, '/admin/applicants'], ['Selected', s.selected, OUTCOME_LINK.selected],
              ['Joined', s.joined, OUTCOME_LINK.joined], ['Rejected', s.rejected, OUTCOME_LINK.rejected], ['In process', s.process, OUTCOME_LINK.process],
            ] as [string, number, string][]).map(([k, v, to]) => (
              <Link key={k} to={to} className="min-w-[7rem] rounded-lg px-3 py-1.5 hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                <span className="block text-[13px] text-white/75">{k}</span>
                <span className="block text-[28px] font-semibold leading-tight">{v}</span>
              </Link>
            ))}
            <p className="col-span-full px-3 text-xs text-white/75">Eligible = {DRIVE_RULE}, out of {m.students.current} current students</p>
          </div>
        </div>
      </section>
    ),

    cards: (
      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard to="/admin/hr-leads" icon="phone" label="HR leads" value={m.leads.length} sub={`${jd} gave a JD or went further`} />
        <StatCard to="/admin/drives?hiring=now" icon="briefcase" label="Drives hiring now" value={drives.filter(isHiringNow).length} sub={`${drives.length} drives in total`} />
        <StatCard to="/admin/hr-leads?due=1" icon="alert" tone={m.due.length ? 'bad' : 'ok'} label="Follow-ups due" value={m.due.length}
          sub={m.due.length ? `${overdue} overdue` : 'Nothing due today'} />
        <StatCard to="/admin/drives" icon="calendar" label="Coming up" value={m.events.length} sub="Interviews and rounds scheduled" />
      </div>
    ),

    funnel: (
      <Card title="HR lead progress" sub={`${where} · How many of the ${m.leads.length} leads got at least this far`} link={['/admin/hr-leads', 'All HR leads']}>
        <BarLinks of={m.leads.length} rows={[
          { id: 'all', label: 'All leads', value: m.leads.length, to: '/admin/hr-leads' },
          ...m.milestones.map(x => ({ id: x.milestone, label: MILESTONE_LABELS[x.milestone], value: x.count, to: `/admin/hr-leads?reached=${x.milestone}` })),
        ]} />
        <p className="text-xs text-vs-mute mt-3">Closed and not-interested leads count as contacted only, unless a drive was created from them.</p>
      </Card>
    ),

    stages: (
      <Card title="Lead stage status" sub={`${where} · Where each lead is right now`} link={['/admin/hr-leads', 'All HR leads']}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {keysOf(LEAD_STAGE_LABELS).map(k => (
            <CountTile key={k} label={LEAD_STAGE_LABELS[k]} value={leadsAt(k)} sub={share(leadsAt(k), m.leads.length)} to={`/admin/hr-leads?stage=${k}`} />
          ))}
        </div>
      </Card>
    ),

    drives: (
      <Card title="Drive overview" sub={`${where} · ${drives.length} drives · ${openings} openings in drives hiring now`} link={['/admin/drives', 'All drives']}>
        <h3 className="text-[13px] font-medium mb-2">By stage</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {keysOf(DRIVE_STAGE_LABELS).map(k => <CountTile key={k} label={DRIVE_STAGE_LABELS[k]} value={drivesAt(k)} to={`/admin/drives?stage=${k}`} />)}
          <CountTile label="Hiring closed" value={drives.filter(p => p.hiring_status === 'closed').length} to="/admin/drives?hiring=closed" />
        </div>
        <h3 className="text-[13px] font-medium mt-4 mb-2">By mode</h3>
        <div className="grid grid-cols-3 gap-2">
          {keysOf(DRIVE_MODE_LABELS).map(k => <CountTile key={k} label={DRIVE_MODE_LABELS[k]} value={drivesIn(k)} to={`/admin/drives?mode=${k}`} />)}
        </div>
      </Card>
    ),

    students: (
      <Card title="Students and approvals" sub={`${where} · Students, selection, and what is waiting for you`}>
        <h3 className="text-[13px] font-medium mb-2">Students</h3>
        <div className="grid grid-cols-3 gap-2">
          <CountTile label="Current students" value={m.students.current} to="/admin/students" />
          <CountTile label="In selection" value={m.students.selecting} to="/admin/cycles" />
          <CountTile label="Talent pool" value={m.students.pool} to="/admin/cycles" />
        </div>
        <p className="text-xs text-vs-mute mt-2">Current students = attendance is on record. {m.students.others > 0 && <>{m.students.others} more students have no attendance yet.</>}</p>
        <h3 className="text-[13px] font-medium mt-4 mb-2">Waiting for approval</h3>
        <div className="grid grid-cols-3 gap-2">
          <CountTile label="Resumes and certificates" value={waiting(pending?.documents)} to="/admin/approvals?tab=documents" />
          <CountTile label="Class 10/12 marks" value={waiting(pending?.marks)} to="/admin/approvals?tab=marks" />
          <CountTile label="Exception claims" value={waiting(pending?.exceptions)} to="/admin/exceptions" />
        </div>
      </Card>
    ),

    candidates: (
      <Card title="Drive candidates" sub={`${where} · Current month`} link={['/admin/applicants', 'All applicants']}>
        <div className="flex items-end gap-6 mb-5">
          <div>
            <div className="text-4xl font-semibold leading-none">{m.monthApps.length}</div>
            <div className="text-xs text-vs-mute mt-1">Candidates this month</div>
          </div>
          <div className="text-sm space-y-0.5 pb-0.5">
            <div><span className="font-semibold">{m.monthSplit.selected}</span> <span className="text-vs-mute">selected</span></div>
            <div><span className="font-semibold">{m.monthSplit.joined}</span> <span className="text-vs-mute">joined</span></div>
          </div>
        </div>
        <h3 className="text-[13px] font-medium mb-2">Candidates per month</h3>
        <ColumnChart data={m.months} label="Candidates per month, last 6 months" />
      </Card>
    ),

    outcomes: (
      <Card title="Outcome of all candidates" sub={`${where} · Selected = offer made · Joined = offer accepted · Rejected = rejected or out of a round`}>
        <div className="space-y-4">
          <SegmentedBar split={s} name="Outcome of all candidates" />
          <Legend split={s} keys={['selected', 'rejected', 'joined', 'process', ...(s.other ? ['other' as const] : [])]} linkOf={k => OUTCOME_LINK[k]} />
          <div className="border-t border-vs-border pt-4">
            <h3 className="text-[13px] font-medium mb-3">Top drives by candidates</h3>
            {m.perDrive.length === 0 ? <p className="text-sm text-vs-mute">No candidates on any drive yet.</p>
              : <StackedRows rows={m.perDrive.map(x => ({ id: x.p.id, to: `/admin/drives/${x.p.id}`, label: x.p.company, sub: `${x.p.role}${x.p.interview_date ? ` · ${fmtDate(x.p.interview_date)}` : ''}`, split: x.split }))} />}
          </div>
        </div>
      </Card>
    ),

    colleges: m.colleges.length === 0 ? null : (
      <Card title="By college" sub="Choose a college to see the whole dashboard for it">
        <div className="overflow-auto">
          <table className="table min-w-[640px]">
            <thead><tr><th>College</th><th className="text-right">Drives</th><th className="text-right">Candidates</th><th className="text-right">Selected</th><th className="text-right">Joined</th><th className="text-right">Rejected</th><th className="text-right">Success rate</th></tr></thead>
            <tbody>{m.colleges.map(c => (
              <tr key={c.c} className="hover:bg-vs-panel/40">
                <td><button className="font-medium text-vs-accent hover:underline" onClick={() => { setCampus(c.c); window.scrollTo(0, 0) }}>{c.c}</button></td>
                <td className="text-right tabular-nums">{c.drives.length}</td>
                <td className="text-right tabular-nums">{c.apps.length}</td>
                <td className="text-right tabular-nums">{c.split.selected}</td>
                <td className="text-right tabular-nums">{c.split.joined}</td>
                <td className="text-right tabular-nums">{c.split.rejected}</td>
                <td className="text-right tabular-nums font-medium">{pct(c.split.selected + c.split.joined, c.apps.length)}%</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
        <p className="text-xs text-vs-mute mt-2">A drive open to every college counts under each college; candidates count under their own college.</p>
      </Card>
    ),

    coordinators: (
      <Card title="Leads by coordinator" sub={`${where} · JD and drive count leads that got at least that far`}>
        {m.coordinators.length === 0 ? <p className="text-sm text-vs-mute">No HR leads yet.</p> : (
          <div className="overflow-auto max-h-80">
            <table className="table">
              <thead><tr><th>Coordinator</th><th className="text-right">Leads</th><th className="text-right">JD</th><th className="text-right">Drive</th></tr></thead>
              <tbody>{m.coordinators.map(c => (
                <tr key={c.name} className="hover:bg-vs-panel/40">
                  <td><Link to={`/admin/hr-leads?coordinator=${encodeURIComponent(c.name || NO_COORDINATOR)}`} className="text-vs-accent hover:underline">{c.name || 'Not assigned'}</Link></td>
                  <td className="text-right tabular-nums font-medium">{c.total}</td>
                  <td className="text-right tabular-nums">{c.jd}</td>
                  <td className="text-right tabular-nums">{c.drive}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </Card>
    ),

    followups: (
      <Card title="Follow-ups due" sub={where} link={['/admin/tasks', 'All tasks']}>
        {m.due.length === 0 ? <p className="text-sm text-vs-mute">No follow-ups due.</p> : (
          <ul className="divide-y divide-vs-border">
            {m.due.slice(0, 6).map(l => (
              <li key={l.id}>
                <Link to={`/admin/hr-leads/${l.id}`} className="flex items-center gap-3 py-2.5 hover:bg-vs-panel/60 -mx-2 px-2 rounded-lg">
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{l.company}</div>
                    <div className="text-xs text-vs-mute truncate">{[l.hr_name, l.hr_mobile, LEAD_STAGE_LABELS[l.lead_stage]].filter(Boolean).join(' · ')}</div>
                  </div>
                  <span className={`ml-auto ${l.next_follow_up! < todayIso() ? 'pill-bad' : 'pill-warn'}`}>
                    {l.next_follow_up! < todayIso() ? `Overdue · ${fmtDate(l.next_follow_up)}` : 'Today'}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    ),

    upcoming: (
      <Card title="Coming up" sub={where} link={['/admin/drives', 'All drives']}>
        {m.events.length === 0 ? <p className="text-sm text-vs-mute">No interviews or rounds scheduled.</p> : (
          <ul className="divide-y divide-vs-border">
            {m.events.slice(0, 6).map(e => (
              <li key={e.id}>
                <Link to={e.to} className="flex items-center gap-3 py-2.5 hover:bg-vs-panel/60 -mx-2 px-2 rounded-lg">
                  <span className="grid place-items-center w-9 h-9 rounded-lg bg-vs-accent/10 text-vs-accent shrink-0"><Icon name="calendar" /></span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium truncate">{e.title}</div>
                    <div className="text-xs text-vs-mute">{e.sub}</div>
                  </div>
                  <span className="ml-auto text-xs text-vs-mute whitespace-nowrap">{e.dateOnly ? fmtDate(e.at) : fmtDateTime(e.at)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    ),
  }
  const shown = layout.order.filter(id => !layout.hidden.includes(id) && sections[id])

  return (
    <div className="space-y-5">
      {newSchemaMissing && <SchemaNotice />}
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Dashboard</h1>
        <button className="btn-ghost ml-auto inline-flex items-center gap-1.5" aria-expanded={customise} onClick={() => setCustomise(!customise)}>
          <Icon name={customise ? 'close' : 'edit'} />{customise ? 'Done' : 'Customise'}</button>
      </div>
      {customise && <Customise layout={layout} save={saveLayout} />}
      {shown.length === 0 && <p className="card text-sm text-vs-mute">Every section is hidden. Use Customise to show some.</p>}
      <div className="flex flex-wrap gap-5">
        {shown.map(id => (
          <div key={id} className={`grid min-w-0 grow basis-full ${WIDE.includes(id) ? '' : 'xl:basis-[calc(50%-0.625rem)]'}`}>{sections[id]}</div>
        ))}
      </div>
    </div>
  )
}

function Card({ title, sub, link, children }: { title: string; sub?: string; link?: [to: string, label: string]; children: ReactNode }) {
  return (
    <section className="card">
      <div className="flex items-start gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          {sub && <p className="text-xs text-vs-mute mt-0.5">{sub}</p>}
        </div>
        {link && <Link to={link[0]} className="ml-auto text-sm text-vs-accent whitespace-nowrap hover:underline">{link[1]} →</Link>}
      </div>
      {children}
    </section>
  )
}

/** Show, hide and reorder sections. Changes apply straight away. */
function Customise({ layout, save }: { layout: Layout; save: (l: Layout | null) => void }) {
  return (
    <section className="card">
      <div className="flex flex-wrap items-start gap-3 mb-3">
        <div>
          <h2 className="font-semibold">Customise dashboard</h2>
          <p className="text-xs text-vs-mute mt-0.5">Tick what you want to see and move it up or down. Saved for you in this browser.</p>
        </div>
        <button className="btn-ghost ml-auto" onClick={() => save(null)}>Reset</button>
      </div>
      <ol className="grid sm:grid-flow-col sm:grid-cols-2 sm:grid-rows-6 gap-x-6">
        {layout.order.map((id, i) => (
          <li key={id} className="flex items-center gap-2 py-1">
            <label className="flex items-center gap-2 text-sm grow">
              <input type="checkbox" checked={!layout.hidden.includes(id)} onChange={() => save(toggleSection(layout, id))} />{SECTIONS[id]}</label>
            <button className="btn-sm disabled:opacity-40" disabled={i === 0} onClick={() => save(moveSection(layout, id, -1))} aria-label={`Move ${SECTIONS[id]} up`}><Icon name="chevron" className="w-3.5 h-3.5 rotate-180" /></button>
            <button className="btn-sm disabled:opacity-40" disabled={i === layout.order.length - 1} onClick={() => save(moveSection(layout, id, 1))} aria-label={`Move ${SECTIONS[id]} down`}><Icon name="chevron" className="w-3.5 h-3.5" /></button>
          </li>
        ))}
      </ol>
    </section>
  )
}
