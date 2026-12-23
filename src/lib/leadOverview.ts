// How far HR leads have got, for the dashboard and the HR Call Details filters.
// Pure: no Supabase, no React.
import type { HrLead, LeadStage, Position } from './types.ts'

/** Milestones in order. A lead that reached one has also passed every earlier one. */
export type Milestone = 'contacted' | 'interested' | 'jd' | 'screening' | 'drive'
export const MILESTONE_LABELS: Record<Milestone, string> = {
  contacted: 'Contacted', interested: 'Interested', jd: 'JD received', screening: 'Profile screening', drive: 'Drive (campus / virtual)',
}
const MILESTONES = Object.keys(MILESTONE_LABELS) as Milestone[]

/** Milestones passed at each stage. A lead that ended keeps only "contacted": how far it got before is not stored. */
const PASSED: Record<LeadStage, number> = {
  new: 0, contacted: 1, follow_up: 1, interested: 2, jd_received: 3, profile_screening: 4,
  virtual_drive: 5, campus_drive: 5, drive_scheduled: 5, not_interested: 1, closed: 1,
}

/** Leads with at least one drive created from them. */
export const leadsWithDrive = (positions: Pick<Position, 'hr_lead_id'>[]) =>
  new Set(positions.map(p => p.hr_lead_id).filter((x): x is string => !!x))

/** Has the lead got at least this far? A drive created from it counts as "drive", whatever its stage says. */
export const hasReached = (l: Pick<HrLead, 'id' | 'lead_stage'>, m: Milestone, withDrive: ReadonlySet<string>) =>
  withDrive.has(l.id) || PASSED[l.lead_stage] > MILESTONES.indexOf(m)

export const milestoneCounts = (leads: Pick<HrLead, 'id' | 'lead_stage'>[], withDrive: ReadonlySet<string>) =>
  MILESTONES.map(m => ({ milestone: m, count: leads.filter(l => hasReached(l, m, withDrive)).length }))

/** URL value for leads nobody is assigned to */
export const NO_COORDINATOR = '__none'

/** One row per coordinator, busiest first; leads without one come last (name ''). */
export function byCoordinator(leads: Pick<HrLead, 'id' | 'lead_stage' | 'coordinator'>[], withDrive: ReadonlySet<string>) {
  const by = new Map<string, typeof leads>()
  for (const l of leads) { const k = l.coordinator.trim(); by.set(k, [...(by.get(k) ?? []), l]) }
  return [...by].map(([name, ls]) => ({
    name, total: ls.length,
    jd: ls.filter(l => hasReached(l, 'jd', withDrive)).length,
    drive: ls.filter(l => hasReached(l, 'drive', withDrive)).length,
  })).sort((a, b) => Number(!a.name) - Number(!b.name) || b.total - a.total || a.name.localeCompare(b.name))
}

/** Database message -> what to do about it, when the new stages are not in the database yet. */
export const leadSaveError = (message: string) => (message.includes('lead_stage_check')
  ? 'This lead stage needs the latest database update. Ask the person who manages the database to run "npm run db:apply", then try again. Nothing was changed.'
  : message)
