// Follow-up reminders from HR leads. Pure: no Supabase, no React.
import type { HrLead } from './types.ts'

export type Due = 'overdue' | 'today' | 'week' | 'later' | 'unscheduled' | 'closed'
export const DUE_LABELS: Record<Due, string> = {
  overdue: 'Overdue', today: 'Today', week: 'Next 7 days', later: 'Later', unscheduled: 'No follow-up date', closed: 'Closed',
}

export const isOpenLead = (l: Pick<HrLead, 'lead_stage'>) => l.lead_stage !== 'closed' && l.lead_stage !== 'not_interested'

/** yyyy-mm-dd plus n days (calendar arithmetic, no time zones). */
export function addDays(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Where a lead's next follow-up falls relative to today (yyyy-mm-dd). */
export function dueOf(l: Pick<HrLead, 'lead_stage' | 'next_follow_up'>, today: string): Due {
  if (!isOpenLead(l)) return 'closed'
  const f = l.next_follow_up
  if (!f) return 'unscheduled'
  if (f < today) return 'overdue'
  if (f === today) return 'today'
  return f <= addDays(today, 7) ? 'week' : 'later'
}

/** Whole days a follow-up is late (0 if not late). */
export const daysLate = (f: string | null, today: string) =>
  f && f < today ? Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${f}T00:00:00Z`)) / 86400000) : 0

/** Adds a dated line to the lead's remark; earlier text is kept as it was. */
export function appendRemark(remark: string, entry: { date: string; by: string; note: string }): string {
  const line = `[${entry.date}${entry.by ? ` · ${entry.by}` : ''}] ${entry.note.trim()}`
  return remark.trim() ? `${remark.replace(/\s+$/, '')}\n${line}` : line
}
