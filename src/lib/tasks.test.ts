import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, daysLate, dueOf } from './tasks.ts'

const T = '2026-12-04'
const lead = (next_follow_up: string | null, lead_stage: 'new' | 'closed' | 'not_interested' = 'new') => ({ next_follow_up, lead_stage })

test('follow-up buckets', () => {
  assert.equal(dueOf(lead('2026-12-01'), T), 'overdue')
  assert.equal(dueOf(lead(T), T), 'today')
  assert.equal(dueOf(lead('2026-12-11'), T), 'week')
  assert.equal(dueOf(lead('2026-12-12'), T), 'later')
  assert.equal(dueOf(lead(null), T), 'unscheduled')
  assert.equal(dueOf(lead('2026-12-01', 'closed'), T), 'closed')
  assert.equal(dueOf(lead('2026-12-01', 'not_interested'), T), 'closed')
})

test('date arithmetic crosses months and years', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02')
  assert.equal(daysLate('2026-11-29', T), 5)
  assert.equal(daysLate(T, T), 0)
  assert.equal(daysLate(null, T), 0)
})
