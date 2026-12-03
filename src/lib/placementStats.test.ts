import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placementStats } from './placementStats.ts'

const today = new Date(2026, 11, 3, 12)
const s = placementStats({
  today,
  poolSize: 12,
  companies: [
    { stage: 'new', next_follow_up: null },
    { stage: 'no_response', next_follow_up: '2026-11-30' },   // overdue
    { stage: 'call_back', next_follow_up: '2026-12-03' },     // today
    { stage: 'hired', next_follow_up: '2026-11-01' },         // closed out: not counted as overdue
  ],
  positions: [{ status: 'open' }, { status: 'closed' }],
  apps: [
    { email: 'A@x.org', status: 'accepted', status_changed_at: '2026-12-01T10:00:00Z', created_at: '2026-10-01T10:00:00Z' },
    { email: 'a@x.org', status: 'rejected', created_at: '2026-10-02T10:00:00Z' },   // same student, other JD
    { email: 'b@x.org', status: 'offered', created_at: '2026-11-02T10:00:00Z' },
    { email: 'c@x.org', status: 'shortlisted', created_at: '2026-11-02T10:00:00Z' },
  ],
  activities: [{ created_at: '2026-12-02T10:00:00Z' }, { created_at: '2026-07-15T10:00:00Z' }, { created_at: '2026-04-01T10:00:00Z' }],
})

test('counts distinct students', () => {
  assert.equal(s.candidates, 3); assert.equal(s.placed, 1); assert.equal(s.offered, 2)
  assert.equal(s.successRate, 33.3)
})
test('pipeline and follow-ups', () => {
  assert.equal(s.companies, 4); assert.equal(s.activeCompanies, 2)
  assert.equal(s.overdue, 1); assert.equal(s.dueToday, 1)
  assert.equal(s.openPositions, 1)
})
test('six months, oldest first; older rows ignored', () => {
  assert.deepEqual(s.months.map(m => m.label), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'])
  assert.equal(s.months[5].placed, 1); assert.equal(s.months[5].interactions, 1)
  assert.equal(s.months[0].interactions, 1)
  assert.equal(s.months.reduce((n, m) => n + m.interactions, 0), 2)
})
test('no candidates → no success rate', () => {
  assert.equal(placementStats({ today, poolSize: 0, companies: [], positions: [], apps: [], activities: [] }).successRate, null)
})
