import { test } from 'node:test'
import assert from 'node:assert/strict'
import { addDays, appendRemark, daysLate, dueOf } from './tasks.ts'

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

test('call notes are appended, never replacing the remark', () => {
  assert.equal(appendRemark('', { date: T, by: 'Nikhil', note: ' Called HR ' }), '[2026-12-04 · Nikhil] Called HR')
  assert.equal(appendRemark('First talk.\n', { date: T, by: '', note: 'Sent JD' }), 'First talk.\n[2026-12-04] Sent JD')
})
