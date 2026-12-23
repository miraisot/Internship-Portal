import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEligibility, driveBlocker, testsResult, interviewResult, poolWindow, canApplyToDrives } from './eligibility.ts'
import type { Application, ExceptionClaim, StudentRecord } from './types.ts'

const now = new Date('2026-12-02T10:00:00Z')
const good: StudentRecord = {
  email: 's@x.org', name: 'S', uid: '1', year: 2, attendance_pct: 80, cgpa: 8.2, last_sem_sgpa: 7,
  backlogs: 0, last_cheating_date: null, last_disciplinary_date: null, campus: 'RGIB',
}
const app = (p: Partial<Application>): Application => ({
  id: 'a', cycle_id: 'c', email: 's@x.org', stage: 'applied', exception_id: null, eligibility: {},
  resume_url: '', webdev_project_repo: '', webdev_project_live: '', agentic_project_repo: '', agentic_project_live: '',
  webdev_score: null, webdev_dsa_score: null, agentic_score: null, agentic_dsa_score: null, interview: {},
  pool_from: null, pool_until: null, failed_at: null, notes: '', created_at: '', ...p,
})
const exc = (p: Partial<ExceptionClaim>): ExceptionClaim => ({
  id: 'e', email: 's@x.org', kind: 'gsoc', detail: '', certificate_url: 'u', certificate_date: '2026-09-01',
  status: 'approved', review_note: '', used_at: null, created_at: '', ...p,
})

test('eligible student passes', () => {
  const r = checkEligibility(good, { now })
  assert.equal(r.eligible, true); assert.equal(r.formOk, true)
})
test('missing college blocks; unknown (undefined) is not checked', () => {
  assert.equal(checkEligibility(good, { now, campus: null }).eligible, false)
  assert.equal(checkEligibility(good, { now, campus: 'RGIB' }).eligible, true)
  assert.equal(checkEligibility(good, { now }).eligible, true)
})
test('75% attendance and CGPA 8 are enough; just below either is not', () => {
  assert.equal(checkEligibility({ ...good, attendance_pct: 75, cgpa: 8 }, { now }).eligible, true)
  assert.equal(checkEligibility({ ...good, attendance_pct: 75, cgpa: 7.99 }, { now }).eligible, false)
  assert.equal(checkEligibility({ ...good, cgpa: 7, last_sem_sgpa: 9 }, { now }).eligible, false)
})
test('drives: attendance and CGPA rule, then the drive limits', () => {
  const p = { max_backlogs: null, batches: [] as string[] }
  const ok = { ...good, attendance_pct: 75, cgpa: 8, batch: '2025-2029' }
  assert.equal(driveBlocker(p, ok), null)
  assert.match(driveBlocker(p, { ...ok, attendance_pct: 74.9 })!, /75% attendance \(yours: 74.9%\)/)
  assert.match(driveBlocker(p, { ...ok, attendance_pct: null, cgpa: null })!, /attendance.*not on record.*CGPA 8.*not on record/)
  assert.match(driveBlocker({ ...p, batches: ['2026-2030'] }, ok)!, /2026-2030/)
  assert.match(driveBlocker({ ...p, max_backlogs: 0 }, { ...ok, backlogs: 1 })!, /backlogs/)
  assert.ok(driveBlocker(p, null))
})
test('cheating 2 months ago blocks, 4 months ago does not', () => {
  assert.equal(checkEligibility({ ...good, last_cheating_date: '2026-10-02' }, { now }).eligible, false)
  assert.equal(checkEligibility({ ...good, last_cheating_date: '2026-08-01' }, { now }).eligible, true)
})
test('backlog or low attendance fails form rules', () => {
  assert.equal(checkEligibility({ ...good, backlogs: 1 }, { now }).formOk, false)
  assert.equal(checkEligibility({ ...good, attendance_pct: 74.9 }, { now }).formOk, false)
})
test('first year is blocked even with an exception', () => {
  const r = checkEligibility({ ...good, year: 1, backlogs: 2 }, { now, exceptions: [exc({})] })
  assert.equal(r.eligible, false)
})
test('approved unused recent exception skips form rules', () => {
  const r = checkEligibility({ ...good, attendance_pct: 50 }, { now, exceptions: [exc({})] })
  assert.equal(r.eligible, true); assert.equal(r.viaException?.id, 'e')
})
test('used, old or pending exception does not count', () => {
  const bad = { ...good, attendance_pct: 50 }
  assert.equal(checkEligibility(bad, { now, exceptions: [exc({ used_at: '2026-10-01' })] }).eligible, false)
  assert.equal(checkEligibility(bad, { now, exceptions: [exc({ certificate_date: '2026-05-01' })] }).eligible, false)
  assert.equal(checkEligibility(bad, { now, exceptions: [exc({ status: 'pending' })] }).eligible, false)
})
test('retake gap of 2 months', () => {
  assert.equal(checkEligibility(good, { now, applications: [app({ stage: 'failed', failed_at: '2026-11-01' })] }).eligible, false)
  assert.equal(checkEligibility(good, { now, applications: [app({ stage: 'failed', failed_at: '2026-09-15' })] }).eligible, true)
})
test('active pool place blocks a new application; expired does not', () => {
  assert.equal(checkEligibility(good, { now, applications: [app({ stage: 'pool', pool_until: '2027-03-01' })] }).eligible, false)
  assert.equal(checkEligibility(good, { now, applications: [app({ stage: 'pool', pool_until: '2026-11-01' })] }).eligible, true)
})
test('tests need 60% overall and 60% DSA on both', () => {
  assert.equal(testsResult({ webdev_score: 70, webdev_dsa_score: 60, agentic_score: 65, agentic_dsa_score: 61 }), true)
  assert.equal(testsResult({ webdev_score: 90, webdev_dsa_score: 59, agentic_score: 65, agentic_dsa_score: 61 }), false)
  assert.equal(testsResult({ webdev_score: 90, webdev_dsa_score: null, agentic_score: 65, agentic_dsa_score: 61 }), null)
})
test('interview needs 60% in every part', () => {
  const full = { project: 60, resume: 70, communication: 80 }
  assert.equal(interviewResult({ webdev: full, agentic: full }), true)
  assert.equal(interviewResult({ webdev: full, agentic: { ...full, resume: 50 } }), false)
  assert.equal(interviewResult({ webdev: full }), null)
})
test('pool lasts 6 months', () => {
  assert.deepEqual(poolWindow(now), { pool_from: '2026-12-02', pool_until: '2027-06-02' })
})

test('drive rule: 75 attendance and CGPA 8 are enough, backlogs and year do not count', () => {
  const r = (attendance_pct: number | null, cgpa: number | null) => canApplyToDrives({ attendance_pct, cgpa, backlogs: 3, year: 1, batch: null } as unknown as StudentRecord)
  assert.deepEqual([r(75, 8), r(74.9, 9), r(90, 7.99), r(null, 9), r(90, null)], [true, false, false, false, false])
})
