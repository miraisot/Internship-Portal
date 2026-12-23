// Pure policy logic: no Supabase, no React, so it can be unit-tested with
// `npm test`. The server repeats the apply-time check in ip_apply().
import { POLICY } from './policy.ts'
import type { Application, ExceptionClaim, InterviewScores, Position, StudentRecord } from './types.ts'

export function addMonths(d: Date, months: number): Date {
  const r = new Date(d.getTime())
  r.setMonth(r.getMonth() + months)
  return r
}
export function isoDate(d: Date): string { return d.toISOString().slice(0, 10) }
function parseDate(s: string | null | undefined): Date | null { return s ? new Date(`${s.slice(0, 10)}T00:00:00Z`) : null }

export interface Check { rule: string; ok: boolean; detail: string }
export interface EligibilityResult {
  eligible: boolean
  formOk: boolean                 // all §3 rules pass
  viaException: ExceptionClaim | null
  checks: Check[]                 // §3 rules, shown to the student one by one
  blockers: string[]              // things an exception cannot skip
}

/** Policy §2-§4 plus the retake gap and "one active application". */
export function checkEligibility(
  record: StudentRecord | null,
  opts: { now?: Date; applications?: Application[]; exceptions?: ExceptionClaim[]; campus?: string | null } = {},
): EligibilityResult {
  const now = opts.now ?? new Date()
  const apps = opts.applications ?? []
  const blockers: string[] = []

  if (!record) {
    return { eligible: false, formOk: false, viaException: null, checks: [],
      blockers: ['No academic record on file yet. Ask the Program Committee to add you.'] }
  }

  const windowStart = addMonths(now, -POLICY.integrityWindowMonths)
  const cheat = parseDate(record.last_cheating_date)
  const disc = parseDate(record.last_disciplinary_date)
  const att = record.attendance_pct ?? 0
  const cgpa = record.cgpa ?? 0

  const checks: Check[] = [
    { rule: 'Integrity', ok: !cheat || cheat <= windowStart,
      detail: `No confirmed cheating case in the last ${POLICY.integrityWindowMonths} months` },
    { rule: 'Conduct', ok: !disc || disc <= windowStart,
      detail: `No disciplinary action or code-of-conduct violation in the last ${POLICY.integrityWindowMonths} months` },
    { rule: 'Attendance', ok: att >= POLICY.minAttendancePct,
      detail: `At least ${POLICY.minAttendancePct}% (yours: ${record.attendance_pct ?? '—'}%)` },
    { rule: 'Academics', ok: cgpa >= POLICY.minCgpa,
      detail: `CGPA ${POLICY.minCgpa} or more (yours: ${record.cgpa ?? '—'})` },
    { rule: 'Backlogs', ok: (record.backlogs ?? 0) === 0,
      detail: `No backlog in UT (yours: ${record.backlogs ?? 0})` },
  ]
  const formOk = checks.every(c => c.ok)

  if ((record.year ?? 0) < POLICY.minYear) blockers.push('Only second-year students and above can apply.')
  // campus: undefined = not checked here (admin views); null = we know it's missing
  if (opts.campus === null) blockers.push('Your college is not set. Ask the Program Committee to add it to your record.')

  const gapStart = addMonths(now, -POLICY.retakeGapMonths)
  const lastFail = apps.filter(a => a.stage === 'failed' && a.failed_at)
    .map(a => parseDate(a.failed_at)!).sort((a, b) => b.getTime() - a.getTime())[0]
  if (lastFail && lastFail > gapStart) {
    blockers.push(`Retake gap: you can apply again from ${isoDate(addMonths(lastFail, POLICY.retakeGapMonths))}.`)
  }

  const today = isoDate(now)
  if (apps.some(a => ['applied', 'test', 'interview'].includes(a.stage))) blockers.push('You already have an application in progress.')
  if (apps.some(a => a.stage === 'pool' && (a.pool_until ?? '') >= today)) blockers.push('You are already in the talent pool.')

  let viaException: ExceptionClaim | null = null
  if (!formOk) {
    const certCutoff = isoDate(addMonths(now, -POLICY.exceptionCertMaxAgeMonths))
    viaException = (opts.exceptions ?? [])
      .filter(e => e.status === 'approved' && !e.used_at && e.certificate_date >= certCutoff)
      .sort((a, b) => b.certificate_date.localeCompare(a.certificate_date))[0] ?? null
  }

  return { eligible: blockers.length === 0 && (formOk || !!viaException), formOk, viaException, checks, blockers }
}

/** Shown wherever a drive says who can apply. */
export const DRIVE_RULE = `${POLICY.minAttendancePct}%+ attendance, CGPA ${POLICY.minCgpa}+`

/** Why a student can't apply to a drive that isn't pool-only, or null if they can: the attendance and
 *  CGPA rule, then the drive's own backlog and batch limits. Same rule as ip_meets_drive() on the server. */
export function driveBlocker(p: Pick<Position, 'max_backlogs' | 'batches'>, r: StudentRecord | null | undefined): string | null {
  if (!r) return 'No academic record on file yet'
  const why = [
    (r.attendance_pct ?? 0) < POLICY.minAttendancePct && `Needs ${POLICY.minAttendancePct}% attendance (yours: ${r.attendance_pct != null ? `${r.attendance_pct}%` : 'not on record'})`,
    (r.cgpa ?? 0) < POLICY.minCgpa && `Needs CGPA ${POLICY.minCgpa} or more (yours: ${r.cgpa ?? 'not on record'})`,
    p.max_backlogs != null && (r.backlogs ?? 0) > p.max_backlogs && `Max ${p.max_backlogs} backlogs`,
    p.batches.length > 0 && !p.batches.includes(r.batch ?? '') && `Batches ${p.batches.join(', ')} only`,
  ].filter(Boolean)
  return why.length ? why.join(' · ') : null
}

/** Meets the attendance and CGPA rule every drive has, before any drive's own limits. */
export const canApplyToDrives = (r: StudentRecord) => driveBlocker({ max_backlogs: null, batches: [] }, r) === null

const pass = (v: number | null | undefined) => v != null && v >= POLICY.passPct

/** Stage 1: each test >= 60% overall AND its DSA section >= 60%. Null = not scored yet. */
export function testsResult(a: Pick<Application, 'webdev_score' | 'webdev_dsa_score' | 'agentic_score' | 'agentic_dsa_score'>): boolean | null {
  const all = [a.webdev_score, a.webdev_dsa_score, a.agentic_score, a.agentic_dsa_score]
  if (all.some(v => v == null)) return null
  return all.every(pass)
}

/** Stage 2: every part of both interviews >= 60%. Null = not scored yet. */
export function interviewResult(i: InterviewScores): boolean | null {
  const parts = (['webdev', 'agentic'] as const).flatMap(k => {
    const p = i[k] ?? {}
    return [p.project, p.resume, p.communication]
  })
  if (parts.some(v => v == null)) return null
  return parts.every(pass)
}

/** Pool dates when a student qualifies today. */
export function poolWindow(now = new Date()): { pool_from: string; pool_until: string } {
  return { pool_from: isoDate(now), pool_until: isoDate(addMonths(now, POLICY.poolMonths)) }
}
