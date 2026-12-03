// Numbers for the placement dashboard, computed from rows the signed-in staff
// member can read (RLS scopes a college admin to their college).
import type { CompanyStage } from './crm.ts'
import { COMPANY_STAGES, followUpState, isOpenStage } from './crm.ts'

type AppStatus = 'applied' | 'shortlisted' | 'offered' | 'accepted' | 'rejected' | 'withdrawn'
export const APP_STATUSES: AppStatus[] = ['applied', 'shortlisted', 'offered', 'accepted', 'rejected', 'withdrawn']

export interface StatsInput {
  companies: { stage: CompanyStage; next_follow_up: string | null }[]
  positions: { status: 'open' | 'closed' }[]
  apps: { email: string; status: AppStatus; status_changed_at?: string; created_at: string }[]
  activities: { created_at: string }[]
  poolSize: number
  today: Date
}

export interface PlacementStats {
  companies: number
  activeCompanies: number
  positions: number
  openPositions: number
  candidates: number          // distinct students who applied to any position
  shortlisted: number
  offered: number              // offered + accepted (got an offer)
  placed: number               // accepted
  rejected: number
  successRate: number | null   // placed students / candidates, %
  poolSize: number
  overdue: number
  dueToday: number
  byStage: { key: CompanyStage; n: number }[]
  byStatus: { key: AppStatus; n: number }[]
  /** last 6 calendar months, oldest first */
  months: { label: string; placed: number; interactions: number }[]
}

const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`

export function placementStats(i: StatsInput): PlacementStats {
  const count = <T,>(xs: T[], f: (x: T) => boolean) => xs.filter(f).length
  const candidates = new Set(i.apps.map(a => a.email.toLowerCase())).size
  const placedSet = new Set(i.apps.filter(a => a.status === 'accepted').map(a => a.email.toLowerCase()))
  const offeredSet = new Set(i.apps.filter(a => a.status === 'offered' || a.status === 'accepted').map(a => a.email.toLowerCase()))

  const months: PlacementStats['months'] = []
  const idx = new Map<string, number>()
  for (let k = 5; k >= 0; k--) {
    const d = new Date(i.today.getFullYear(), i.today.getMonth() - k, 1)
    idx.set(monthKey(d), months.length)
    months.push({ label: d.toLocaleString('en', { month: 'short' }), placed: 0, interactions: 0 })
  }
  for (const a of i.apps) {
    if (a.status !== 'accepted') continue
    const m = idx.get(monthKey(new Date(a.status_changed_at ?? a.created_at)))
    if (m != null) months[m].placed++
  }
  for (const a of i.activities) {
    const m = idx.get(monthKey(new Date(a.created_at)))
    if (m != null) months[m].interactions++
  }

  const open = i.companies.filter(c => isOpenStage(c.stage))
  return {
    companies: i.companies.length,
    activeCompanies: count(open, c => c.stage !== 'new'),
    positions: i.positions.length,
    openPositions: count(i.positions, p => p.status === 'open'),
    candidates,
    shortlisted: count(i.apps, a => a.status === 'shortlisted'),
    offered: offeredSet.size,
    placed: placedSet.size,
    rejected: count(i.apps, a => a.status === 'rejected'),
    successRate: candidates ? Math.round((placedSet.size / candidates) * 1000) / 10 : null,
    poolSize: i.poolSize,
    overdue: count(open, c => followUpState(c.next_follow_up, i.today) === 'overdue'),
    dueToday: count(open, c => followUpState(c.next_follow_up, i.today) === 'today'),
    byStage: COMPANY_STAGES.map(key => ({ key, n: count(i.companies, c => c.stage === key) })),
    byStatus: APP_STATUSES.map(key => ({ key, n: count(i.apps, a => a.status === key) })),
    months,
  }
}

/** Gaps in the data that someone should fix. Thresholds are tweakable here. */
export const STALE_APPLIED_DAYS = 14

export interface DataIssue { key: string; label: string; items: { id: string; name: string; link: string }[] }

export function dataIssues(i: {
  companies: { id: string; name: string; stage: CompanyStage; next_follow_up: string | null; owner_email: string }[]
  contacts: { company_id: string; name: string; email: string; phone: string }[]
  positions: { id: string; company: string; role: string; status: 'open' | 'closed'; apply_by: string | null; company_id: string | null }[]
  apps: { id: string; position_id: string; email: string; status: AppStatus; created_at: string; status_changed_at?: string }[]
  today: Date
}): DataIssue[] {
  const open = i.companies.filter(c => isOpenStage(c.stage))
  const withContacts = new Set(i.contacts.map(k => k.company_id))
  const todayIso = `${i.today.getFullYear()}-${String(i.today.getMonth() + 1).padStart(2, '0')}-${String(i.today.getDate()).padStart(2, '0')}`
  const staleBefore = i.today.getTime() - STALE_APPLIED_DAYS * 86400000
  const pos = new Map(i.positions.map(p => [p.id, p]))
  const co = (c: { id: string; name: string }) => ({ id: c.id, name: c.name, link: `/admin/companies/${c.id}` })
  const issues: DataIssue[] = [
    { key: 'no_follow_up', label: 'Active companies with no next follow-up date',
      items: open.filter(c => c.stage !== 'new' && !c.next_follow_up).map(co) },
    { key: 'no_contact', label: 'Companies with no contact person', items: open.filter(c => !withContacts.has(c.id)).map(co) },
    { key: 'no_owner', label: 'Companies with no owner', items: open.filter(c => !c.owner_email).map(co) },
    { key: 'unreachable', label: 'Contacts with no email or phone',
      items: i.contacts.filter(k => !k.email && !k.phone).map(k => ({
        id: `${k.company_id}:${k.name}`, name: `${k.name} · ${i.companies.find(c => c.id === k.company_id)?.name ?? ''}`, link: `/admin/companies/${k.company_id}` })) },
    { key: 'expired_jd', label: 'Open positions past their apply-by date',
      items: i.positions.filter(p => p.status === 'open' && p.apply_by && p.apply_by < todayIso).map(p => ({
        id: p.id, name: `${p.role} · ${p.company}`, link: p.company_id ? `/admin/companies/${p.company_id}` : '/admin/positions' })) },
    { key: 'stale_applied', label: `Applicants still "applied" after ${STALE_APPLIED_DAYS} days`,
      items: i.apps.filter(a => a.status === 'applied' && new Date(a.status_changed_at ?? a.created_at).getTime() < staleBefore).map(a => ({
        id: a.id, name: `${a.email} · ${pos.get(a.position_id)?.role ?? ''}`, link: '/admin/positions' })) },
  ]
  return issues.filter(x => x.items.length)
}
