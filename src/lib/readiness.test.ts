import { test } from 'node:test'
import assert from 'node:assert/strict'
import { emptyReadiness, overallOf, readinessCsv, readinessSummary, trackerRows, type Readiness } from './readiness.ts'

const today = new Date(2026, 11, 10, 12)
const allPassed = (email: string): Readiness => ({ ...emptyReadiness(email),
  resume: 'passed', webdev: 'passed', agentic: 'passed', github: 'passed', linkedin: 'passed', practice: 'passed' })

test('first-years are not eligible, whatever their items say', () => {
  assert.equal(overallOf(allPassed('a@x.org'), 1, today), 'not_eligible')
})
test('no row means not started', () => {
  assert.equal(overallOf(undefined, 2, today), 'not_started')
  assert.equal(overallOf(emptyReadiness('a@x.org'), 2, today), 'not_started')
})
test('all six passed is ready, even with an old due date', () => {
  assert.equal(overallOf({ ...allPassed('a@x.org'), next_due: '2026-12-01' }, 3, today), 'ready')
})
test('blocked beats at risk', () => {
  assert.equal(overallOf({ ...emptyReadiness('a@x.org'), resume: 'blocked', resume_score: 5 }, 2, today), 'blocked')
})
test('a score under 12 or an overdue step is at risk', () => {
  assert.equal(overallOf({ ...emptyReadiness('a@x.org'), resume: 'in_progress', resume_score: 11 }, 2, today), 'at_risk')
  assert.equal(overallOf({ ...emptyReadiness('a@x.org'), resume_score: 12, product_score: 14 }, 2, today), 'not_started')
  assert.equal(overallOf({ ...emptyReadiness('a@x.org'), next_due: '2026-12-09' }, 2, today), 'at_risk')
  assert.equal(overallOf({ ...emptyReadiness('a@x.org'), next_due: '2026-12-10' }, 2, today), 'not_started')
})
test('any started item is in progress', () => {
  assert.equal(overallOf({ ...emptyReadiness('a@x.org'), github: 'passed' }, null, today), 'in_progress')
})

const roster = [
  { email: 'A@x.org', name: 'Asha', year: 2, campus: 'JU' },
  { email: 'b@x.org', name: 'Bilal, "B"', year: 3, campus: 'RGIB' },
  { email: 'c@x.org', name: null, year: 1, campus: 'JU' },
]
const rows = trackerRows(roster, [allPassed('a@x.org'), { ...emptyReadiness('b@x.org'), resume: 'passed', practice: 'blocked' }], today)

test('roster rows match readiness rows case-insensitively', () => {
  assert.deepEqual(rows.map(r => r.overall), ['ready', 'blocked', 'not_eligible'])
})
test('summary counts eligible students only per item', () => {
  const s = readinessSummary(rows)
  assert.equal(s.total, 3); assert.equal(s.eligible, 2)
  assert.equal(s.overall.ready, 1); assert.equal(s.overall.not_eligible, 1)
  assert.equal(s.passed.resume, 2); assert.equal(s.passed.practice, 1)
})
test('csv escapes quotes and keeps one line per student', () => {
  const csv = readinessCsv(rows)
  assert.equal(csv.split('\n').length, 4)
  assert.match(csv, /"Bilal, ""B"""/)
})
