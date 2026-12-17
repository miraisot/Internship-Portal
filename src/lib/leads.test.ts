import { test } from 'node:test'
import assert from 'node:assert/strict'
import { collegesToColumns, leadCollegeText, leadColleges, leadInView } from './leads.ts'

const view = (campus: string) => (c: string | null) => !campus || c === campus

test('leads saved before the update keep their one college', () => {
  assert.deepEqual(leadColleges({ campus: 'JU' }), ['JU'])
  assert.deepEqual(leadColleges({ campus: 'JU', campuses: [] }), ['JU'])
  assert.equal(leadCollegeText({ campus: 'JU' }), 'JU')
})

test('all colleges show, main one first, outside college last', () => {
  const l = { campus: 'RGIB' as const, campuses: ['Hi-Tech' as const, 'RGIB' as const], other_college: ' ABC College ' }
  assert.equal(leadCollegeText(l), 'RGIB, Hi-Tech, ABC College')
})

test('college view: any of the colleges; outside-only leads only under all colleges', () => {
  const l = { campus: 'RGIB' as const, campuses: ['RGIB' as const, 'JU' as const] }
  assert.deepEqual(['', 'RGIB', 'JU', 'Hi-Tech'].map(c => leadInView(l, view(c))), [true, true, true, false])
  const other = { campus: null, campuses: [], other_college: 'ABC College' }
  assert.deepEqual(['', 'RGIB'].map(c => leadInView(other, view(c))), [true, false])
})

test('saving: main college is the first picked one the admin manages', () => {
  assert.deepEqual(collegesToColumns(['JU', 'RGIB'], null, ['Hi-Tech', 'RGIB', 'JU']), { campus: 'JU', campuses: ['JU', 'RGIB'], other_college: '' })
  assert.deepEqual(collegesToColumns(['JU', 'RGIB'], ' ABC ', ['RGIB']), { campus: 'RGIB', campuses: ['RGIB', 'JU'], other_college: 'ABC' })
  assert.deepEqual(collegesToColumns([], 'ABC', ['RGIB']), { campus: null, campuses: [], other_college: 'ABC' })
})
