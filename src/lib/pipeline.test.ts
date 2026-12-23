import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildSnapshot, driveProgress, mean, outcomeOf } from './pipeline.ts'
import type { Position, PositionApplication, Round, RoundResult, StudentDocument } from './types.ts'

const pos = (o: Partial<Position> = {}): Position => ({
  id: 'p1', company: 'Acme', role: 'SDE intern', description: '', location: '', stipend: '', apply_by: null,
  status: 'open', campuses: [], hiring_status: 'active', pool_only: true, min_cgpa: null, max_backlogs: null,
  batches: [], stipend_amount: null, created_at: '2026-01-01', ...o,
})
const app = (status: PositionApplication['status'] = 'applied'): PositionApplication =>
  ({ id: 'a1', position_id: 'p1', email: 'S@x.edu', status, created_at: '2026-01-01' })
const rounds: Round[] = [
  { id: 'r1', position_id: 'p1', seq: 1, name: '', kind: 'aptitude', scheduled_at: null },
  { id: 'r2', position_id: 'p1', seq: 2, name: '', kind: 'technical', scheduled_at: null },
  { id: 'rx', position_id: 'other', seq: 1, name: '', kind: 'hr', scheduled_at: null },
]
const res = (round_id: string, result: RoundResult['result']): RoundResult => ({ round_id, email: 's@x.edu', result, note: '' })

test('no results yet: awaiting round 1', () => {
  const d = driveProgress(pos(), app(), rounds, [])
  assert.equal(d.rounds.length, 2)
  assert.equal(d.status, 'Awaiting round 1')
  assert.equal(d.active, true)
})

test('shortlisted in round 1: shortlisted for round 2 (email match is case-insensitive)', () => {
  const d = driveProgress(pos(), app(), rounds, [res('r1', 'shortlisted')])
  assert.equal(d.status, 'Shortlisted for round 2')
  assert.match(d.where, /Round 2 of 2/)
})

test('not shortlisted stops the pipeline', () => {
  const d = driveProgress(pos(), app(), rounds, [res('r1', 'shortlisted'), res('r2', 'not_shortlisted')])
  assert.equal(d.status, 'Not shortlisted')
  assert.equal(d.active, false)
})

test('all rounds cleared: awaiting offer; offer and acceptance win', () => {
  const all = [res('r1', 'shortlisted'), res('r2', 'shortlisted')]
  assert.equal(driveProgress(pos(), app(), rounds, all).status, 'Awaiting offer')
  assert.equal(driveProgress(pos(), app('offered'), rounds, all).status, 'Offer made')
  assert.equal(driveProgress(pos(), app('accepted'), rounds, all).status, 'Placed')
})

test('company closed hiring with a round still pending', () => {
  const d = driveProgress(pos({ hiring_status: 'closed' }), app(), rounds, [res('r1', 'shortlisted')])
  assert.equal(d.status, 'Company closed hiring')
  assert.equal(d.active, false)
})

test('dashboard outcome: offered = selected, accepted = joined, out of a round = rejected', () => {
  const o = (status: PositionApplication['status'], results: RoundResult[] = [], p = pos()) =>
    outcomeOf(driveProgress(p, app(status), rounds, results))
  assert.equal(o('offered'), 'selected')
  assert.equal(o('accepted'), 'joined')
  assert.equal(o('rejected'), 'rejected')
  assert.equal(o('applied', [res('r1', 'not_shortlisted')]), 'rejected')
  assert.equal(o('applied', [res('r1', 'absent')]), 'rejected')
  assert.equal(o('applied', [res('r1', 'shortlisted')]), 'process')
  assert.equal(o('withdrawn'), 'other')
  assert.equal(o('applied', [], pos({ hiring_status: 'closed' })), 'other')
})

test('mean ignores missing values', () => {
  assert.equal(mean([80, null, 90, undefined]), 85)
  assert.equal(mean([]), null)
})

test('a cancelled drive stops like closed hiring, but an offer still wins', () => {
  const d = driveProgress(pos({ drive_stage: 'cancelled' }), app(), rounds, [res('r1', 'shortlisted')])
  assert.equal(d.status, 'Drive cancelled')
  assert.equal(d.active, false)
  assert.equal(driveProgress(pos({ drive_stage: 'cancelled' }), app(), [], []).status, 'Drive cancelled')
  assert.equal(driveProgress(pos({ drive_stage: 'cancelled' }), app('offered'), rounds, []).status, 'Offer made')
})

test('resumes and certificates both wait for approval', () => {
  const doc = (kind: StudentDocument['kind'], status: StudentDocument['status'] = 'pending'): StudentDocument =>
    ({ id: kind, email: 's@x.edu', kind, title: kind, path: 'u/docs/x.pdf', issued_on: null, status, review_note: '', created_at: '' })
  const snap = (documents: StudentDocument[]) => buildSnapshot({
    record: null, applications: [], exceptions: [], cycles: [], positions: [], positionApps: [], rounds: [], results: [], documents, marks: [],
  })
  assert.deepEqual([snap([doc('resume')]).hasResume, snap([doc('resume')]).pendingApprovals], [true, 1])
  assert.deepEqual([snap([doc('resume')]).resumeApproved, snap([doc('resume', 'approved')]).resumeApproved, snap([doc('resume', 'approved')]).pendingApprovals], [false, true, 0])
  assert.deepEqual([snap([doc('certificate')]).hasResume, snap([doc('certificate')]).pendingApprovals], [false, 1])
})
