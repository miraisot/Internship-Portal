import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beforeCopy, planUidUpdate } from './studentUpdate.ts'
import type { StudentRecord } from './types.ts'

const rec = (email: string, uid: string | null, name: string, campus: 'Hi-Tech' | 'RGIB' | 'JU', more: Partial<StudentRecord> = {}): StudentRecord =>
  ({ email, uid, name, campus, year: 1, attendance_pct: null, cgpa: null, last_sem_sgpa: null, backlogs: 0, last_cheating_date: null, last_disciplinary_date: null, ...more })
const db = [
  rec('a@x.com', '435', 'Anshu Yadav', 'Hi-Tech'),
  rec('a2@x.com', '435', 'Anshu  Yadav', 'Hi-Tech', { attendance_pct: 50 }),
  rec('b@x.com', '246', 'saina kumari', 'RGIB', { attendance_pct: 98.3, branch: 'CSE' }),
  rec('c@x.com', '157', 'Someone Else', 'Hi-Tech'),
]
const all = { mine: ['Hi-Tech', 'RGIB', 'JU'] as const, isSuper: true }
// Same shape as the attendance report the colleges send
const H = ['#', 'Student', 'Student ID', 'Campus', 'Batch', 'Section', 'Present', 'Attendance %']

test('the attendance report: matched by Student ID, only attendance changes', () => {
  const p = planUidUpdate([H, ['1', 'Anshu Yadav', '435', 'HITECH', '2026', 'A', '91', '100'], ['2', 'saina kumari', '246', 'RGIB', '2026', 'AIML', '114', '98.3']], db, all)
  assert.deepEqual(p.fields, ['attendance_pct'])
  assert.deepEqual(p.ignoredColumns, ['Batch', 'Section', 'Present'])
  const [a, b] = p.rows
  assert.equal(a.status, 'update')
  assert.deepEqual(a.emails, ['a@x.com', 'a2@x.com'], 'every record of the student')
  assert.deepEqual(a.set, { attendance_pct: 100 })
  assert.match(a.reasons[0], /2 records/)
  assert.equal(b.status, 'same')
  assert.deepEqual(b.set, {})
})

test('blank cells never clear a value; other fields are never sent', () => {
  const p = planUidUpdate([['uid', 'cgpa', 'branch'], ['246', '', '']], db, all)
  assert.equal(p.rows[0].status, 'same')
  assert.deepEqual(p.rows[0].set, {})
})

test('wrong student, wrong college, unknown ID, bad values and repeats are not saved', () => {
  const p = planUidUpdate([H,
    ['1', 'Rishabh Kumar Tyagi', '157', 'HITECH', '', '', '', '3.1'],
    ['2', 'saina kumari', '246', 'JU', '', '', '', '90'],
    ['3', 'New Person', '999', 'RGIB', '', '', '', '80'],
    ['4', 'Anshu Yadav', '435', 'HITECH', '', '', '', '101'],
    ['5', 'Anshu Yadav', '435', 'HITECH', '', '', '', '90']], db, all)
  assert.deepEqual(p.rows.map(r => r.status), ['check', 'not_found', 'not_found', 'error', 'error'])
  assert.match(p.rows[0].reasons[0], /Someone Else/)
  assert.match(p.rows[1].reasons.join(' '), /Not changed: 1 record\(s\) .* in RGIB/)
  assert.match(p.rows[4].reasons[0], /also on row 5|also on row 4/)
})

test('admins only touch their own colleges', () => {
  const p = planUidUpdate([['Student ID', 'Attendance %'], ['246', '80']], db, { mine: ['Hi-Tech'], isSuper: false })
  assert.equal(p.rows[0].status, 'error')
})

test('sheet problems', () => {
  assert.match(planUidUpdate([['email', 'cgpa'], ['a@x.com', '8']], db, all).error!, /Student ID/)
  assert.match(planUidUpdate([['uid', 'name'], ['435', 'x']], db, all).error!, /No column to update/)
  assert.equal(planUidUpdate([['uid', 'Attendance %'], ['435.0', '91%']], db, all).rows[0].set.attendance_pct, 91)
})

test('a copy of the current values is kept for every record that changes', () => {
  const p = planUidUpdate([['uid', 'Attendance %'], ['435', '90']], db, all)
  assert.deepEqual(beforeCopy(p.rows, db, p.fields).rows, [['a@x.com', '435', 'Anshu Yadav', 'Hi-Tech', null], ['a2@x.com', '435', 'Anshu  Yadav', 'Hi-Tech', 50]])
})

test('the same ID in another college is left alone', () => {
  const two = [...db, rec('k@x.com', '246', 'Kartik', 'Hi-Tech')]
  const p = planUidUpdate([H, ['1', 'saina kumari', '246', 'RGIB', '', '', '', '90']], two, all)
  assert.equal(p.rows[0].status, 'update')
  assert.deepEqual(p.rows[0].emails, ['b@x.com'])
})

test('a wrong name never hides an error', () => {
  const p = planUidUpdate([H, ['1', 'Not Saina', '246', 'RGIB', '', '', '', '900']], db, all)
  assert.equal(p.rows[0].status, 'error')
})
