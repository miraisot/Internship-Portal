// Pure helpers shared by the student header snapshot, the student Hiring
// pipeline page and the admin student snapshot. No Supabase, no React.
import { checkEligibility } from './eligibility.ts'
import {
  ROUND_KIND_LABELS, STAGE_LABELS,
  type Application, type Cycle, type ExceptionClaim, type Marks, type Position, type PositionApplication,
  type Round, type RoundResult, type StudentDocument, type StudentRecord,
} from './types.ts'

export type DriveTone = 'ok' | 'bad' | 'info' | 'warn' | 'mute'
export interface DriveProgress {
  position: Position
  application: PositionApplication
  rounds: Round[]
  /** results keyed by round id */
  results: Record<string, RoundResult | undefined>
  /** e.g. "Round 2 of 3 · Technical interview" */
  where: string
  /** e.g. "Shortlisted for round 3" */
  status: string
  tone: DriveTone
  /** still moving (not rejected / out / closed) */
  active: boolean
}

/** Where a student stands in one company drive. */
export function driveProgress(position: Position, application: PositionApplication, allRounds: Round[], allResults: RoundResult[]): DriveProgress {
  const email = application.email.toLowerCase()
  const rounds = allRounds.filter(r => r.position_id === position.id).sort((a, b) => a.seq - b.seq)
  const results: Record<string, RoundResult | undefined> = {}
  for (const r of rounds) results[r.id] = allResults.find(x => x.round_id === r.id && x.email.toLowerCase() === email)
  const base = { position, application, rounds, results }
  const n = rounds.length
  const roundName = (i: number) => `Round ${i + 1} of ${n} · ${rounds[i].name || ROUND_KIND_LABELS[rounds[i].kind]}`

  if (application.status === 'accepted') return { ...base, where: 'Offer accepted', status: 'Placed', tone: 'ok', active: false }
  if (application.status === 'offered') return { ...base, where: 'All rounds done', status: 'Offer made', tone: 'ok', active: true }
  if (application.status === 'rejected') return { ...base, where: n ? `${n} rounds` : 'Applied', status: 'Not selected', tone: 'bad', active: false }
  if (application.status === 'withdrawn') return { ...base, where: 'Withdrawn', status: 'Withdrawn', tone: 'mute', active: false }

  // A cancelled drive stops like a company closing hiring
  const stopped = position.hiring_status === 'closed' || position.drive_stage === 'cancelled'
  const stopText = position.drive_stage === 'cancelled' ? 'Drive cancelled' : 'Company closed hiring'

  // Walk the rounds in order
  for (let i = 0; i < n; i++) {
    const res = results[rounds[i].id]?.result ?? 'pending'
    if (res === 'not_shortlisted') return { ...base, where: roundName(i), status: 'Not shortlisted', tone: 'bad', active: false }
    if (res === 'absent') return { ...base, where: roundName(i), status: 'Absent', tone: 'bad', active: false }
    if (res === 'pending') {
      return { ...base, where: roundName(i), status: stopped ? stopText : i === 0 ? 'Awaiting round 1' : `Shortlisted for round ${i + 1}`, tone: stopped ? 'mute' : 'info', active: !stopped }
    }
  }
  if (n > 0) return { ...base, where: `All ${n} rounds cleared`, status: 'Awaiting offer', tone: 'ok', active: !stopped }
  if (stopped) return { ...base, where: 'Applied', status: stopText, tone: 'mute', active: false }
  return { ...base, where: 'Applied', status: application.status === 'shortlisted' ? 'Shortlisted' : 'Rounds not announced yet', tone: 'info', active: true }
}

/** Company is hiring and the drive is not over. */
export const isHiringNow = (p: Position) => p.hiring_status === 'active' && p.drive_stage !== 'cancelled' && p.drive_stage !== 'completed'

/** Dashboard bucket for one applicant: offered = selected, accepted = joined, out of a round or rejected = rejected. */
export type Outcome = 'selected' | 'rejected' | 'joined' | 'process' | 'other'
export function outcomeOf(d: DriveProgress): Outcome {
  const s = d.application.status
  if (s === 'accepted') return 'joined'
  if (s === 'offered') return 'selected'
  if (d.tone === 'bad') return 'rejected'
  if (s === 'withdrawn' || !d.active) return 'other'
  return 'process'
}

export interface Snapshot {
  eligible: boolean
  eligibleFor: string | null          // open cycle name the student can apply to
  failedRules: string[]
  attendance: number | null
  cgpa: number | null
  cycleStage: string | null           // "Cycle 3 · Test"
  drives: DriveProgress[]
  activeDrives: DriveProgress[]
  /** Resumes, certificates and marks waiting for an admin */
  pendingApprovals: number
  hasResume: boolean
  /** Approval is for the record: applying to a drive does not wait for it */
  resumeApproved: boolean
}

export interface SnapshotInput {
  record: StudentRecord | null
  campus?: string | null
  applications: Application[]
  exceptions: ExceptionClaim[]
  cycles: Cycle[]
  positions: Position[]
  positionApps: PositionApplication[]
  rounds: Round[]
  results: RoundResult[]
  documents: StudentDocument[]
  marks: Marks[]
  now?: Date
}

/** Everything the quick snapshot shows, for one student. */
export function buildSnapshot(i: SnapshotInput): Snapshot {
  const now = i.now ?? new Date()
  const elig = checkEligibility(i.record, { applications: i.applications, exceptions: i.exceptions, campus: i.campus, now })
  const open = i.cycles.find(c => c.status === 'open' && new Date(c.apply_until) > now)
  const active = i.applications.find(a => ['applied', 'test', 'interview', 'pool'].includes(a.stage))
  const activeCycle = active && i.cycles.find(c => c.id === active.cycle_id)
  const drives = i.positionApps
    .map(pa => { const p = i.positions.find(x => x.id === pa.position_id); return p ? driveProgress(p, pa, i.rounds, i.results) : null })
    .filter((d): d is DriveProgress => !!d)
  return {
    eligible: elig.eligible,
    eligibleFor: elig.eligible && open ? open.name : null,
    failedRules: [...elig.checks.filter(c => !c.ok).map(c => c.rule), ...elig.blockers],
    attendance: i.record?.attendance_pct ?? null,
    cgpa: i.record?.cgpa ?? null,
    cycleStage: active ? `${activeCycle?.name ?? 'Cycle'} · ${STAGE_LABELS[active.stage]}` : null,
    drives,
    activeDrives: drives.filter(d => d.active),
    pendingApprovals: i.documents.filter(d => d.status === 'pending').length + i.marks.filter(m => m.status === 'pending').length,
    hasResume: i.documents.some(d => d.kind === 'resume'),
    resumeApproved: i.documents.some(d => d.kind === 'resume' && d.status === 'approved'),
  }
}

/** Mean of the numbers that are present; null if none. */
export function mean(xs: Array<number | null | undefined>): number | null {
  const v = xs.filter((x): x is number => typeof x === 'number' && Number.isFinite(x))
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null
}
