import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stepCounts, stepFinder } from './applicants.ts'
import { scoped, type ReportData } from './reports.ts'
import type { Position, PositionApplication, Round, RoundResult, RoundResultValue } from './types.ts'

const pos = (id: string, hiring_status: Position['hiring_status'] = 'active'): Position => ({
  id, company: id, role: 'Intern', description: '', location: '', stipend: '', apply_by: null, status: 'open', campuses: [],
  hiring_status, pool_only: false, min_cgpa: null, max_backlogs: null, batches: [], stipend_amount: null, created_at: '',
})
const app = (position_id: string, email: string, status: PositionApplication['status'] = 'applied'): PositionApplication =>
  ({ id: `${position_id}-${email}`, position_id, email, status, created_at: '2026-12-01T00:00:00Z' })
const round = (id: string, position_id: string, seq: number) => ({ id, position_id, seq, name: '', kind: 'aptitude', scheduled_at: null }) as Round
const res = (round_id: string, email: string, result: RoundResultValue): RoundResult => ({ round_id, email, result, note: '' })

const data: ReportData = {
  positions: [pos('p'), pos('bare'), pos('shut', 'closed')],
  // rounds deliberately out of order; seq has a gap (a round was deleted)
  rounds: [round('b', 'p', 5), round('a', 'p', 1)],
  results: [res('a', 'two@x.in', 'shortlisted'), res('a', 'done@x.in', 'shortlisted'), res('b', 'done@x.in', 'shortlisted'), res('a', 'out@x.in', 'not_shortlisted')],
  apps: [app('p', 'one@x.in'), app('p', 'Two@x.in'), app('p', 'done@x.in'), app('p', 'out@x.in'), app('p', 'sel@x.in', 'offered'),
    app('p', 'join@x.in', 'accepted'), app('p', 'left@x.in', 'withdrawn'), app('bare', 'one@x.in'), app('shut', 'one@x.in')],
  records: [], leads: [],
}
const all = { inView: () => true, openTo: () => true, studentInView: () => true }
const { applicants } = scoped(data, all)
const { stepOf, roundsOf } = stepFinder(data.rounds, data.results)

test('each applicant is in the step they are waiting for', () => {
  assert.deepEqual(applicants.map(a => [a.app.id, stepOf(a)]), [
    ['p-one@x.in', 'r1'], ['p-Two@x.in', 'r2'], ['p-done@x.in', 'offer'], ['p-out@x.in', 'rejected'], ['p-sel@x.in', 'selected'],
    ['p-join@x.in', 'joined'], ['p-left@x.in', 'other'], ['bare-one@x.in', 'applied'], ['shut-one@x.in', 'other'],
  ])
})

test('counts add up to every applicant and follow the pipeline order', () => {
  const c = stepCounts(applicants.map(stepOf))
  assert.equal(c.reduce((n, x) => n + x.n, 0), applicants.length)
  assert.deepEqual(c.map(x => x.step), ['applied', 'r1', 'r2', 'offer', 'selected', 'joined', 'rejected', 'other'])
})

test('round results are listed in round order, whatever the email case', () => {
  assert.deepEqual(roundsOf(applicants[1]).map(x => [x.round.id, x.result]), [['a', 'shortlisted'], ['b', 'pending']])
})
