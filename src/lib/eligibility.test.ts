import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkEligibility, testsResult, interviewResult, poolWindow } from './eligibility.ts'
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
test('SGPA alone above 8 is enough', () => {
  assert.equal(checkEligibility({ ...good, cgpa: 7, last_sem_sgpa: 8.5 }, { now }).eligible, true)
})
test('exactly 8 is not above 8', () => {
  assert.equal(checkEligibility({ ...good, cgpa: 8, last_sem_sgpa: 8 }, { now }).eligible, false)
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
