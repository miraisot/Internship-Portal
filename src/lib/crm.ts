// Company outreach pipeline. Stage list must match the check constraints on
// ip_companies.stage and ip_company_activities.outcome in supabase/schema.sql.

export const COMPANY_STAGES = [
  'new', 'no_response', 'call_back', 'not_hiring', 'hiring',
  'jd_received', 'profiles_shared', 'interviewing', 'hired', 'closed',
] as const
export type CompanyStage = typeof COMPANY_STAGES[number]

export const COMPANY_STAGE_LABELS: Record<CompanyStage, string> = {
  new: 'Not contacted',
  no_response: 'No response',
  call_back: 'Call back later',
  not_hiring: 'Not hiring now',
  hiring: 'Hiring – JD awaited',
  jd_received: 'JD received',
  profiles_shared: 'Profiles shared',
  interviewing: 'Interviews on',
  hired: 'Hired from us',
  closed: 'Closed',
}

/** Pill colour per stage (classes from index.css). */
export const COMPANY_STAGE_PILL: Record<CompanyStage, string> = {
  new: 'pill-mute', no_response: 'pill-bad', call_back: 'pill-warn', not_hiring: 'pill-mute',
  hiring: 'pill-info', jd_received: 'pill-info', profiles_shared: 'pill-info', interviewing: 'pill-info',
  hired: 'pill-ok', closed: 'pill-mute',
}

/**
 * Default follow-up when an outcome is logged without a date. Tweak here.
 * Unit: days or months. null = no follow-up.
 */
export const FOLLOW_UP_DEFAULTS: Record<CompanyStage, { days?: number; months?: number } | null> = {
  new: null,
  no_response: { days: 3 },        // didn't pick up: try again in a few days
  call_back: { months: 1 },        // "hiring later": 1 month unless they gave a date
  not_hiring: { months: 3 },       // check back next quarter
  hiring: { days: 3 },             // chase the JD
  jd_received: { days: 7 },        // share profiles within a week
  profiles_shared: { days: 7 },    // ask for feedback on profiles
  interviewing: { days: 7 },       // ask for results
  hired: null,
  closed: null,
}

/** Local calendar date as YYYY-MM-DD (not UTC, so late-evening logs keep today's date). */
export function localIso(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export function defaultFollowUp(stage: CompanyStage, from: Date): string | null {
  const rule = FOLLOW_UP_DEFAULTS[stage]
  if (!rule) return null
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  if (rule.months) d.setMonth(d.getMonth() + rule.months)
  if (rule.days) d.setDate(d.getDate() + rule.days)
  return localIso(d)
}

/** Stages where the relationship is still being worked. */
export const isOpenStage = (s: CompanyStage) => s !== 'hired' && s !== 'closed'

export type FollowUpState = 'overdue' | 'today' | 'soon' | 'later'
/** soon = within the next 7 days. */
export function followUpState(date: string | null, today: Date): FollowUpState | null {
  if (!date) return null
  const t = localIso(today)
  if (date < t) return 'overdue'
  if (date === t) return 'today'
  const week = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7)
  return date <= localIso(week) ? 'soon' : 'later'
}

/** Dropdown choices for companies. "Other…" in the form allows anything else. */
export const INDUSTRIES = [
  'IT services', 'SaaS / product', 'AI / ML', 'FinTech', 'EdTech', 'HealthTech', 'E-commerce',
  'Consulting', 'Cybersecurity', 'Gaming', 'Media / marketing', 'Manufacturing',
] as const
export const LOCATIONS = [
  'Bengaluru', 'Hyderabad', 'Pune', 'Mumbai', 'Delhi NCR', 'Chennai', 'Kolkata',
  'Ahmedabad', 'Jaipur', 'Indore', 'Remote', 'Outside India',
] as const

/** The fixed list plus any other values already saved, so past entries stay selectable. */
export function withExisting(base: readonly string[], used: string[]): string[] {
  const extra = [...new Set(used.map(v => v.trim()).filter(v => v && !base.includes(v)))].sort()
  return [...base, ...extra]
}
