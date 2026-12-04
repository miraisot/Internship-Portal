// Readiness tracker: the six items every student must pass in the 3-week
// sprint, and how a student's overall state follows from them.

export const READINESS_STATUSES = ['not_started', 'in_progress', 'passed', 'blocked'] as const
export type ReadinessStatus = typeof READINESS_STATUSES[number]
export const STATUS_LABELS: Record<ReadinessStatus, string> = {
  not_started: 'Not started', in_progress: 'In progress', passed: 'Passed', blocked: 'Blocked',
}
export const STATUS_PILL: Record<ReadinessStatus, string> = {
  not_started: 'pill-mute', in_progress: 'pill-info', passed: 'pill-ok', blocked: 'pill-bad',
}

export const READINESS_ITEMS = [
  { key: 'resume', label: 'Resume', short: 'Resume', link: 'resume_url' },
  { key: 'webdev', label: 'Web Dev product', short: 'Web Dev', link: 'webdev_live' },
  { key: 'agentic', label: 'Agentic AI product', short: 'Agentic AI', link: 'agentic_live' },
  { key: 'github', label: 'GitHub', short: 'GitHub', link: 'github_url' },
  { key: 'linkedin', label: 'LinkedIn', short: 'LinkedIn', link: 'linkedin_url' },
  { key: 'practice', label: 'Mock interviews and test', short: 'Practice', link: null },
] as const
export type ItemKey = typeof READINESS_ITEMS[number]['key']
export type LinkKey = 'resume_url' | 'webdev_live' | 'agentic_live' | 'github_url' | 'linkedin_url' | 'analytics_url'
export const LINK_LABELS: Record<LinkKey, string> = {
  resume_url: 'Resume (PDF link)', webdev_live: 'Web Dev product (live URL)', agentic_live: 'Agentic AI product (live URL)',
  github_url: 'GitHub profile', linkedin_url: 'LinkedIn profile', analytics_url: 'Analytics dashboard',
}

/** Gate scorecards are out of 20; 12 (60%) passes. */
export const PASS_SCORE = 12

export interface Readiness extends Record<ItemKey, ReadinessStatus>, Record<LinkKey, string> {
  email: string
  mentor_email: string
  resume_score: number | null
  product_score: number | null
  next_step: string
  next_due: string | null
  notes: string
  updated_at?: string
  updated_by?: string
}

export interface RosterStudent { email: string; name: string | null; year: number | null; campus: string | null }

export function emptyReadiness(email: string): Readiness {
  return {
    email: email.toLowerCase(), mentor_email: '',
    resume: 'not_started', webdev: 'not_started', agentic: 'not_started',
    github: 'not_started', linkedin: 'not_started', practice: 'not_started',
    resume_score: null, product_score: null,
    resume_url: '', webdev_live: '', agentic_live: '', github_url: '', linkedin_url: '', analytics_url: '',
    next_step: '', next_due: null, notes: '',
  }
}

export const OVERALL = ['ready', 'at_risk', 'blocked', 'in_progress', 'not_started', 'not_eligible'] as const
export type Overall = typeof OVERALL[number]
export const OVERALL_LABELS: Record<Overall, string> = {
  ready: 'Ready', at_risk: 'At risk', blocked: 'Blocked', in_progress: 'In progress',
  not_started: 'Not started', not_eligible: 'Not eligible yet',
}
export const OVERALL_PILL: Record<Overall, string> = {
  ready: 'pill-ok', at_risk: 'pill-warn', blocked: 'pill-bad', in_progress: 'pill-info',
  not_started: 'pill-mute', not_eligible: 'pill-mute',
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * A student's overall state, worked out from the items (never typed in):
 * first-years are not eligible yet; all six passed = ready; any item blocked =
 * blocked; a gate score under the pass mark or an overdue next step = at risk.
 */
export function overallOf(r: Readiness | undefined, year: number | null, today = new Date()): Overall {
  if (year === 1) return 'not_eligible'
  if (!r) return 'not_started'
  const st = READINESS_ITEMS.map(i => r[i.key])
  if (st.every(s => s === 'passed')) return 'ready'
  if (st.includes('blocked')) return 'blocked'
  const lowScore = [r.resume_score, r.product_score].some(s => s != null && s < PASS_SCORE)
  const overdue = !!r.next_due && r.next_due < iso(today)
  if (lowScore || overdue) return 'at_risk'
  if (st.some(s => s !== 'not_started')) return 'in_progress'
  return 'not_started'
}

export interface TrackerRow { student: RosterStudent; r: Readiness | undefined; overall: Overall }

export function trackerRows(roster: RosterStudent[], rows: Readiness[], today = new Date()): TrackerRow[] {
  const by = new Map(rows.map(r => [r.email.toLowerCase(), r]))
  return roster.map(s => {
    const r = by.get(s.email.toLowerCase())
    return { student: s, r, overall: overallOf(r, s.year, today) }
  })
}

/** Counts for the summary bar: overall states, and how many passed each item (eligible students only). */
export function readinessSummary(rows: TrackerRow[]) {
  const overall = Object.fromEntries(OVERALL.map(o => [o, 0])) as Record<Overall, number>
  rows.forEach(t => { overall[t.overall]++ })
  const eligible = rows.filter(t => t.overall !== 'not_eligible')
  const passed = Object.fromEntries(READINESS_ITEMS.map(i => [i.key, eligible.filter(t => t.r?.[i.key] === 'passed').length])) as Record<ItemKey, number>
  return { total: rows.length, eligible: eligible.length, overall, passed }
}

export function readinessCsv(rows: TrackerRow[]): string {
  const head = ['Name', 'Email', 'College', 'Year', 'Mentor', 'Overall', ...READINESS_ITEMS.map(i => i.short),
    'Resume /20', 'Product /20', 'Next step', 'Due', 'Resume link', 'Web Dev live', 'Agentic AI live', 'GitHub', 'LinkedIn', 'Analytics']
  const body = rows.map(({ student: s, r, overall }) => [
    s.name ?? '', s.email, s.campus ?? '', s.year ?? '', r?.mentor_email ?? '', OVERALL_LABELS[overall],
    ...READINESS_ITEMS.map(i => STATUS_LABELS[r?.[i.key] ?? 'not_started']),
    r?.resume_score ?? '', r?.product_score ?? '', r?.next_step ?? '', r?.next_due ?? '',
    r?.resume_url ?? '', r?.webdev_live ?? '', r?.agentic_live ?? '', r?.github_url ?? '', r?.linkedin_url ?? '', r?.analytics_url ?? '',
  ])
  return [head, ...body].map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n')
}
