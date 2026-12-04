import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collegeTable, csvSafe, followUpsTable, placedTable, scoped, type ReportData, type Scope } from './reports.ts'
import type { Campus, HrLead, Position, PositionApplication, StudentRecord } from './types.ts'

const pos = (id: string, campuses: Campus[]): Position => ({
  id, company: `Co ${id}`, role: 'Intern', description: '', location: 'Jaipur', stipend: '₹20,000', apply_by: null, status: 'open', campuses,
  hiring_status: 'active', pool_only: false, min_cgpa: null, max_backlogs: null, batches: [], stipend_amount: 20000, created_at: '2026-11-01T00:00:00Z',
})
const rec = (email: string, campus: Campus): StudentRecord => ({
  email, name: email.split('@')[0], uid: null, year: 3, attendance_pct: 90, cgpa: 8, last_sem_sgpa: 8, backlogs: 0,
  last_cheating_date: null, last_disciplinary_date: null, campus, batch: '2027',
})
const app = (id: string, position_id: string, email: string, status: PositionApplication['status']): PositionApplication =>
  ({ id, position_id, email, status, created_at: '2026-11-10T00:00:00Z' })
const lead = (id: string, campus: Campus, next_follow_up: string | null, lead_stage: HrLead['lead_stage'] = 'follow_up'): HrLead => ({
  id, campus, company: `Lead ${id}`, hr_name: '', hr_mobile: '+91 98000 00000', hr_email: '', address: '', lead_source: 'linkedin', technology: '',
  coordinator: '', lead_stage, lead_date: '2026-11-01', next_follow_up, remark: '', created_at: '', updated_at: '',
})

const data: ReportData = {
  positions: [pos('p1', []), pos('p2', ['RGIB'])],
  apps: [app('a1', 'p1', 'ana@x.in', 'accepted'), app('a2', 'p1', 'ben@x.in', 'offered'), app('a3', 'p1', 'cy@x.in', 'applied'), app('a4', 'p2', 'ben@x.in', 'accepted')],
  rounds: [], results: [],
  records: [rec('ana@x.in', 'Hi-Tech'), rec('ben@x.in', 'RGIB'), rec('cy@x.in', 'Hi-Tech')],
  leads: [lead('l1', 'Hi-Tech', '2026-12-01'), lead('l2', 'RGIB', '2026-12-04'), lead('l3', 'Hi-Tech', '2026-11-20', 'closed'), lead('l4', 'Hi-Tech', '2026-12-09')],
}
const scope = (campus: Campus | ''): Scope => ({
  inView: c => !campus || c === campus,
  openTo: cs => !campus || cs.length === 0 || cs.includes(campus),
  studentInView: c => !campus || c === campus,
})

test('placed list: joined first, follows the college filter', () => {
  const all = placedTable(scoped(data, scope('')).applicants)
  assert.deepEqual(all.rows.map(r => [r[1], r[10]]), [['ana@x.in', 'Joined'], ['ben@x.in', 'Joined'], ['ben@x.in', 'Selected']])
  const hitech = placedTable(scoped(data, scope('Hi-Tech')).applicants)
  assert.deepEqual(hitech.rows.map(r => r[1]), ['ana@x.in'])   // p2 is RGIB-only; ben is RGIB
})

test('college summary counts each student once', () => {
  const s = scoped(data, scope(''))
  const t = collegeTable(data, s.positions, s.applicants, ['Hi-Tech', 'RGIB'])
  // college, on record, drives open, applied, selected, joined, with offer, offer rate
  assert.deepEqual(t.rows[0], ['Hi-Tech', 2, 1, 2, 0, 1, 1, 50])
  assert.deepEqual(t.rows[1], ['RGIB', 1, 2, 1, 1, 1, 1, 100])
})

test('follow-ups due: open leads up to today, most late first', () => {
  const t = followUpsTable(data.leads, '2026-12-04')
  assert.deepEqual(t.rows.map(r => [r[2], r[1]]), [['Lead l1', 3], ['Lead l2', 0]])
})

test('CSV cells that would run as formulas are quoted', () => {
  assert.equal(csvSafe('=HYPERLINK("http://x")'), `'=HYPERLINK("http://x")`)
  assert.equal(csvSafe('@SUM(A1)'), `'@SUM(A1)`)
  assert.equal(csvSafe('+91 98000 00000'), '+91 98000 00000')
  assert.equal(csvSafe('-5'), '-5')
  assert.equal(csvSafe(-5), '-5')
  assert.equal(csvSafe(null), '')
})
