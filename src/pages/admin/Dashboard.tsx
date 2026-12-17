import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useAdminCampus } from '../../lib/adminCampus'
import { leadInView } from '../../lib/leads'
import { localIso, todayIso, usePlacementData } from '../../lib/placementData'
import { driveProgress, outcomeOf } from '../../lib/pipeline'
import { fmtDate, fmtDateTime } from '../../lib/useStudentData'
import { LEAD_STAGE_LABELS, ROUND_KIND_LABELS, type Campus, type PositionApplication } from '../../lib/types'
import { ColumnChart, Legend, SegmentedBar, StackedRows, emptySplit } from '../../components/charts'
import { Icon } from '../../components/icons'
import { SchemaNotice, StatCard } from '../../components/ui'

const pct = (n: number, d: number) => (d ? Math.round((n / d) * 10000) / 100 : 0)
const CLOSED_LEAD = ['closed', 'not_interested']

/** Placement dashboard for the college chosen in the top bar. Read-only. */
export default function Dashboard() {
  const { campus, inView, fixed, allLabel, colleges: myColleges } = useAdminCampus()
  const { d, error, newSchemaMissing, campusOf } = usePlacementData()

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
    const due = leads.filter(l => l.next_follow_up && l.next_follow_up <= today && !CLOSED_LEAD.includes(l.lead_stage))
      .sort((a, b) => a.next_follow_up!.localeCompare(b.next_follow_up!))
    const ids = new Set(all.drives.map(p => p.id))
    const events = [
      ...all.drives.filter(p => p.interview_date && p.interview_date >= today && p.drive_stage !== 'cancelled')
        .map(p => ({ id: `d${p.id}`, at: p.interview_date!, title: `${p.company} · ${p.role}`, sub: 'Interview day', to: `/admin/drives/${p.id}`, dateOnly: true })),
      ...d.rounds.filter(r => ids.has(r.position_id) && r.scheduled_at && r.scheduled_at >= now.toISOString())
        .map(r => { const p = posById.get(r.position_id)!; return { id: `r${r.id}`, at: r.scheduled_at!, title: `${p.company} · ${r.name || ROUND_KIND_LABELS[r.kind]}`, sub: `Round ${r.seq}`, to: `/admin/drives/${p.id}`, dateOnly: false } }),
    ].sort((a, b) => a.at.localeCompare(b.at)).slice(0, 6)

    const colleges = !campus && myColleges.length > 1 ? myColleges.map(c => ({ c, ...scope(c) })) : []
    return { all, monthApps, monthSplit, months, perDrive, leads, due, events, colleges }
  }, [d, campus, campusOf, inView, fixed, myColleges])

  if (error) return <p className="text-rose-300 text-sm">{error}</p>
  if (!m) return <p className="text-vs-mute">Loading…</p>

  const s = m.all.split
  const candidates = m.all.apps.length
  const success = pct(s.selected + s.joined, candidates)
  const openDrives = m.all.drives.filter(p => p.hiring_status === 'active' && p.drive_stage !== 'cancelled' && p.drive_stage !== 'completed').length
  const where = campus || allLabel

  return (
    <div className="space-y-5">
      {newSchemaMissing && <SchemaNotice />}

      {/* Headline panel */}
      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-mirai-blue via-[#1f63d6] to-mirai-teal text-white p-6 sm:p-8 shadow-md">
        <div aria-hidden="true" className="absolute -right-16 -top-20 w-80 h-80 rounded-full border-[28px] border-white/10" />
        <div aria-hidden="true" className="absolute right-10 -bottom-24 w-56 h-56 rounded-full bg-white/10" />
        <div className="relative flex flex-wrap items-end gap-x-10 gap-y-6">
          <div>
            <h1 className="text-2xl font-semibold">Placement Analytics</h1>
            <p className="text-white/80 text-sm mt-1">{where} · company drives</p>
            <div className="mt-5">
              <div className="text-5xl font-semibold leading-none">{success}%</div>
              <div className="text-white/80 text-sm mt-2">Success rate <span className="text-white/60">(selected + joined, of all candidates)</span></div>
            </div>
          </div>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-8 gap-y-4">
            {[
              ['Drives', m.all.drives.length], ['Candidates', candidates], ['Selected', s.selected],
              ['Joined', s.joined], ['Rejected', s.rejected], ['In process', s.process],
            ].map(([k, v]) => (
              <div key={k as string} className="min-w-[7rem]">
                <dt className="text-[13px] text-white/75">{k}</dt>
                <dd className="text-[28px] font-semibold leading-tight">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <StatCard icon="briefcase" label="Drives hiring now" value={openDrives} sub={`${m.all.drives.length} drives in total`} />
        <StatCard icon="phone" label="HR leads" value={m.leads.length}
          sub={`${m.leads.filter(l => l.lead_stage === 'interested').length} interested · ${m.leads.filter(l => l.lead_stage === 'drive_scheduled').length} drive scheduled`} />
        <StatCard icon="alert" tone={m.due.length ? 'bad' : 'ok'} label="Follow-ups due" value={m.due.length}
          sub={m.due.length ? `${m.due.filter(l => l.next_follow_up! < todayIso()).length} overdue` : 'Nothing due today'} />
        <StatCard icon="calendar" label="Coming up" value={m.events.length} sub="Interviews and rounds scheduled" />
      </div>

      <div className="grid xl:grid-cols-5 gap-5">
        <section className="card xl:col-span-2">
          <h2 className="font-semibold">Drive candidates</h2>
          <p className="text-xs text-vs-mute">Current month</p>
          <div className="flex items-end gap-6 mt-3 mb-5">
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
        </section>

        <section className="card xl:col-span-3 space-y-4">
          <div>
            <h2 className="font-semibold">Outcome of all candidates</h2>
            <p className="text-xs text-vs-mute">Selected = offer made · Joined = offer accepted · Rejected = rejected or out of a round</p>
          </div>
          <SegmentedBar split={s} name="Outcome of all candidates" />
          <Legend split={s} keys={['selected', 'rejected', 'joined', 'process', ...(s.other ? ['other' as const] : [])]} />
          <div className="border-t border-vs-border pt-4">
            <h3 className="text-[13px] font-medium mb-3">Top drives by candidates</h3>
            {m.perDrive.length === 0 ? <p className="text-sm text-vs-mute">No candidates on any drive yet.</p>
              : <StackedRows rows={m.perDrive.map(x => ({ id: x.p.id, label: x.p.company, sub: `${x.p.role}${x.p.interview_date ? ` · ${fmtDate(x.p.interview_date)}` : ''}`, split: x.split }))} />}
          </div>
        </section>
      </div>

      {m.colleges.length > 0 && (
        <section className="card">
          <h2 className="font-semibold mb-3">By college</h2>
          <div className="overflow-auto">
            <table className="table min-w-[640px]">
              <thead><tr><th>College</th><th className="text-right">Drives</th><th className="text-right">Candidates</th><th className="text-right">Selected</th><th className="text-right">Joined</th><th className="text-right">Rejected</th><th className="text-right">Success rate</th></tr></thead>
              <tbody>{m.colleges.map(c => (
                <tr key={c.c}>
                  <td className="font-medium">{c.c}</td>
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
        </section>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="card">
          <div className="flex items-center mb-3">
            <h2 className="font-semibold">Follow-ups due</h2>
            <Link to="/admin/hr-leads" className="ml-auto text-sm text-vs-accent">All HR calls →</Link>
          </div>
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
        </section>

        <section className="card">
          <div className="flex items-center mb-3">
            <h2 className="font-semibold">Coming up</h2>
            <Link to="/admin/drives" className="ml-auto text-sm text-vs-accent">All drives →</Link>
          </div>
          {m.events.length === 0 ? <p className="text-sm text-vs-mute">No interviews or rounds scheduled.</p> : (
            <ul className="divide-y divide-vs-border">
              {m.events.map(e => (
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
        </section>
      </div>
    </div>
  )
}

