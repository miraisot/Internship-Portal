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
