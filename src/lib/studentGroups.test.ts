import { test } from 'node:test'
import assert from 'node:assert/strict'
import { groupStudents } from './studentGroups.ts'
import type { StudentRecord } from './types.ts'

const r = (email: string, uid: string | null, campus: 'Hi-Tech' | 'RGIB' | 'JU', more: Partial<StudentRecord> = {}): StudentRecord =>
  ({ email, uid, name: null, campus, year: null, attendance_pct: null, cgpa: null, last_sem_sgpa: null, backlogs: 0, last_cheating_date: null, last_disciplinary_date: null, ...more })

test('one student per Student ID and college, with every email', () => {
  const g = groupStudents([
    r('a1@x.com', '337', 'JU', { name: 'Rahul', attendance_pct: 72.8 }),
    r('a2@x.com', '337 ', 'JU', { name: 'Rahul singh', attendance_pct: 72.8, year: 1, batch: '2026-2030' }),
    r('k@x.com', '43', 'RGIB', { attendance_pct: 71.8 }),
    r('v@x.com', '43', 'Hi-Tech', { name: 'varun' }),
    r('n1@x.com', null, 'RGIB'), r('n2@x.com', null, 'RGIB'),
  ])
  assert.equal(g.length, 5, 'same ID in two colleges = two students; no ID = one per email')
  const rahul = g[0]
  assert.deepEqual(rahul.records.map(x => x.email), ['a2@x.com', 'a1@x.com'], 'most complete first')
  assert.equal(rahul.merged.name, 'Rahul singh')
  assert.equal(rahul.merged.year, 1)
  assert.deepEqual(g.map(x => x.current), [true, true, false, false, false])
})

test('a field missing on the main record comes from another email', () => {
  const [s] = groupStudents([r('a@x.com', '1', 'JU', { name: 'A', year: 2, branch: 'CSE' }), r('b@x.com', '1', 'JU', { cgpa: 8.2 })])
  assert.equal(s.merged.cgpa, 8.2)
  assert.equal(s.merged.email, 'a@x.com')
})
