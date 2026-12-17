// Rows for the Placed candidates page and the CSV reports. Pure: no Supabase, no React.
import { driveProgress, outcomeOf, type Outcome } from './pipeline.ts'
import { daysLate, dueOf, DUE_LABELS, isOpenLead } from './tasks.ts'
import { contactText } from './contacts.ts'
import { leadCollegeText, leadInView } from './leads.ts'
import {
  CAMPUSES, DRIVE_MODE_LABELS, DRIVE_STAGE_LABELS, LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, ROUND_KIND_LABELS, ROUND_RESULT_LABELS, WORK_MODE_LABELS,
  type Campus, type HrLead, type Position, type PositionApplication, type Round, type RoundResult, type StudentRecord,
} from './types.ts'

/** The slice of placement data the reports read (see usePlacementData). */
export interface ReportData {
  positions: Position[]
  apps: PositionApplication[]
  rounds: Round[]
  results: RoundResult[]
  records: StudentRecord[]
  leads: HrLead[]
}

/** The admin's college filter (see useAdminCampus). */
export interface Scope {
  inView: (c: string | null | undefined) => boolean
  openTo: (cs: Campus[]) => boolean
  studentInView: (c: string | null | undefined) => boolean
}

export type Cell = string | number | null | undefined
export interface Table { header: string[]; rows: Cell[][] }

export interface Applicant {
  app: PositionApplication
  position: Position
  record: StudentRecord | undefined
  outcome: Outcome
  /** e.g. "Round 2 of 3 · Technical interview" */
  where: string
  status: string
}

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 1000) / 10 : null)
export const packageOf = (p: Position) => p.stipend || (p.stipend_amount != null ? String(p.stipend_amount) : '')
export const campusesLabel = (cs: Campus[]) => (cs.length ? cs.join(', ') : 'All colleges')

/** Drives and applicants in the admin's current college view (same rule as Drive Details). */
export function scoped(d: ReportData, s: Scope) {
  const recordOf = new Map(d.records.map(r => [r.email.toLowerCase(), r]))
  const positions = d.positions.filter(p => s.openTo(p.campuses))
  const byId = new Map(positions.map(p => [p.id, p]))
  const applicants: Applicant[] = []
  for (const app of d.apps) {
    const position = byId.get(app.position_id)
    if (!position) continue
    const record = recordOf.get(app.email.toLowerCase())
    if (!s.studentInView(record?.campus)) continue
    const dp = driveProgress(position, app, d.rounds, d.results)
    applicants.push({ app, position, record, outcome: outcomeOf(dp), where: dp.where, status: dp.status })
  }
  return { positions, applicants, leads: d.leads.filter(l => leadInView(l, s.inView)), recordOf }
}

/** Students with an offer: accepted (Joined) or offered (Selected). */
export const placedOf = (applicants: Applicant[]) =>
  applicants.filter(a => a.outcome === 'joined' || a.outcome === 'selected')
    .sort((a, b) => (a.outcome === b.outcome ? 0 : a.outcome === 'joined' ? -1 : 1)
      || (a.record?.name ?? a.app.email).localeCompare(b.record?.name ?? b.app.email))

export const OUTCOME_LABEL: Record<Outcome, string> = { joined: 'Joined', selected: 'Selected', rejected: 'Rejected', process: 'In process', other: 'Withdrawn / closed' }

export function placedTable(applicants: Applicant[]): Table {
  return {
    header: ['name', 'email', 'uid', 'college', 'batch', 'branch', 'cgpa', 'company', 'role', 'package', 'status', 'drive_date', 'location'],
    rows: placedOf(applicants).map(({ app, position: p, record: r, outcome }) => [
      r?.name, app.email.toLowerCase(), r?.uid, r?.campus, r?.batch, r?.branch, r?.cgpa,
      p.company, p.role, packageOf(p), OUTCOME_LABEL[outcome], p.interview_date ?? '', p.location,
    ]),
  }
}

export function driveSummaryTable(positions: Position[], applicants: Applicant[]): Table {
  return {
    header: ['company', 'role', 'colleges', 'drive_stage', 'mode', 'drive_date', 'technology', 'openings', 'package', 'hiring', 'coordinator',
      'applicants', 'in_process', 'selected', 'joined', 'rejected', 'success_rate_pct'],
    rows: positions.map(p => {
      const a = applicants.filter(x => x.position.id === p.id)
      const n = (o: Outcome) => a.filter(x => x.outcome === o).length
      return [p.company, p.role, campusesLabel(p.campuses), DRIVE_STAGE_LABELS[p.drive_stage ?? 'planned'], p.mode ? DRIVE_MODE_LABELS[p.mode] : '',
        p.interview_date ?? '', p.technology ?? '', p.openings ?? '', packageOf(p), p.hiring_status, p.coordinator ?? '',
        a.length, n('process'), n('selected'), n('joined'), n('rejected'), pct(n('selected') + n('joined'), a.length)]
    }),
  }
}

export function pipelineTable(applicants: Applicant[], rounds: Round[], results: RoundResult[]): Table {
  return {
    header: ['name', 'email', 'uid', 'college', 'batch', 'branch', 'company', 'role', 'application_status', 'outcome', 'where', 'current_status', 'rounds', 'applied_on'],
    rows: applicants.map(({ app, position: p, record: r, outcome, where, status }) => {
      const e = app.email.toLowerCase()
      const rs = rounds.filter(x => x.position_id === p.id).sort((a, b) => a.seq - b.seq)
        .map((rd, i) => `R${i + 1} ${rd.name || ROUND_KIND_LABELS[rd.kind]}: ${ROUND_RESULT_LABELS[results.find(x => x.round_id === rd.id && x.email.toLowerCase() === e)?.result ?? 'pending']}`)
      return [r?.name, e, r?.uid, r?.campus, r?.batch, r?.branch, p.company, p.role, app.status, OUTCOME_LABEL[outcome], where, status, rs.join('; '), app.created_at.slice(0, 10)]
    }),
  }
}

/** Contacts after the main one, as one cell: "Name (Designation) · mobile · email; …". */
const otherContacts = (l: HrLead) => (l.contacts ?? []).map(contactText).filter(Boolean).join('; ')

export function leadsTable(leads: HrLead[], today: string): Table {
  return {
    header: ['company', 'hr_name', 'hr_designation', 'hr_mobile', 'hr_email', 'other_contacts', 'address', 'college', 'mode', 'source', 'technology', 'coordinator', 'stage', 'lead_date', 'next_follow_up', 'follow_up', 'remark'],
    rows: leads.map(l => [l.company, l.hr_name, l.hr_designation ?? '', l.hr_mobile, l.hr_email, otherContacts(l), l.address, leadCollegeText(l), l.work_mode ? WORK_MODE_LABELS[l.work_mode] : '', LEAD_SOURCE_LABELS[l.lead_source], l.technology, l.coordinator,
      LEAD_STAGE_LABELS[l.lead_stage], l.lead_date, l.next_follow_up ?? '', DUE_LABELS[dueOf(l, today)], l.remark]),
  }
}

/** Open leads whose follow-up is today or earlier, most late first. */
export function followUpsTable(leads: HrLead[], today: string): Table {
  const due = leads.filter(l => isOpenLead(l) && l.next_follow_up && l.next_follow_up <= today)
    .sort((a, b) => a.next_follow_up!.localeCompare(b.next_follow_up!))
  return {
    header: ['next_follow_up', 'days_late', 'company', 'hr_name', 'hr_designation', 'hr_mobile', 'hr_email', 'other_contacts', 'college', 'coordinator', 'stage', 'remark'],
    rows: due.map(l => [l.next_follow_up, daysLate(l.next_follow_up, today), l.company, l.hr_name, l.hr_designation ?? '', l.hr_mobile, l.hr_email, otherContacts(l), leadCollegeText(l), l.coordinator, LEAD_STAGE_LABELS[l.lead_stage], l.remark]),
  }
}

export function companyTable(positions: Position[], applicants: Applicant[]): Table {
  const by = new Map<string, { name: string; drives: number; a: Applicant[] }>()
  for (const p of positions) {
    const k = p.company.trim().toLowerCase()
    const g = by.get(k) ?? { name: p.company.trim(), drives: 0, a: [] }
    g.drives++
    by.set(k, g)
  }
  for (const a of applicants) by.get(a.position.company.trim().toLowerCase())?.a.push(a)
  const rows = [...by.values()].map(g => {
    const n = (o: Outcome) => g.a.filter(x => x.outcome === o).length
    return [g.name, g.drives, g.a.length, n('selected'), n('joined'), n('rejected'), n('process'), pct(n('selected') + n('joined'), g.a.length)] as Cell[]
  }).sort((a, b) => Number(b[3]) + Number(b[4]) - Number(a[3]) - Number(a[4]) || String(a[0]).localeCompare(String(b[0])))
  return { header: ['company', 'drives', 'applicants', 'selected', 'joined', 'rejected', 'in_process', 'success_rate_pct'], rows }
}

/** One row per college: students on record and how many have an offer. Students are counted once. */
export function collegeTable(d: ReportData, positions: Position[], applicants: Applicant[], colleges: readonly Campus[] = CAMPUSES): Table {
  const rows = colleges.map(c => {
    const students = d.records.filter(r => r.campus === c).length
    const a = applicants.filter(x => x.record?.campus === c)
    const uniq = (f: (x: Applicant) => boolean) => new Set(a.filter(f).map(x => x.app.email.toLowerCase())).size
    const placed = uniq(x => x.outcome === 'joined' || x.outcome === 'selected')
    return [c, students, positions.filter(p => !p.campuses.length || p.campuses.includes(c)).length, uniq(() => true),
      uniq(x => x.outcome === 'selected'), uniq(x => x.outcome === 'joined'), placed, pct(placed, students)] as Cell[]
  })
  return { header: ['college', 'students_on_record', 'drives_open', 'students_applied', 'students_selected', 'students_joined', 'students_with_offer', 'offer_rate_pct'], rows }
}

/** Spreadsheet apps run a cell starting with = + - @ as a formula; quote those (plain numbers / phone numbers stay as they are). */
export function csvSafe(v: Cell): string {
  const s = v == null ? '' : String(v)
  return typeof v === 'string' && /^[=+\-@\t\r]/.test(s) && !/^[+-]?[\d\s().-]+$/.test(s) ? `'${s}` : s
}
