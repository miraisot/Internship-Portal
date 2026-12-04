import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canEditDriveFor, canEditPipelineIn, canEditPostFor, canManage, collegesOf, staffFromWhoami } from './access.ts'

const special = staffFromWhoami({ super: true, role: 'special', admin_campus: null, admin_campuses: [] })
const twoApproved = staffFromWhoami({ super: false, role: 'approved', admin_campus: 'Hi-Tech', admin_campuses: ['RGIB', 'Hi-Tech'] })
const oneCollege = staffFromWhoami({ super: false, role: 'college', admin_campus: 'JU', admin_campuses: ['JU'] })

test('whoami: college list, with a fallback for older databases', () => {
  assert.deepEqual(twoApproved.admin_campuses, ['Hi-Tech', 'RGIB'])
  assert.deepEqual(staffFromWhoami({ role: 'approved', admin_campus: 'JU' }).admin_campuses, ['JU'])
  assert.deepEqual(staffFromWhoami({ role: 'college', admin_campuses: ['JU', 'Nowhere'] }).admin_campuses, ['JU'])
  assert.deepEqual(staffFromWhoami(null), { super: false, role: null, admin_campus: null, admin_campuses: [], campus: null })
  assert.deepEqual(collegesOf(special), ['Hi-Tech', 'RGIB', 'JU'])
})

test('a two-college approved admin manages and edits only those two', () => {
  assert.ok(canManage(twoApproved, 'RGIB') && canManage(twoApproved, 'Hi-Tech'))
  assert.ok(!canManage(twoApproved, 'JU') && !canManage(twoApproved, null))
  assert.ok(canEditPipelineIn(twoApproved, 'RGIB'))
  assert.ok(!canEditPipelineIn(twoApproved, 'JU'))
})

test('drives: every college of the drive must be the admin\'s', () => {
  assert.ok(canEditDriveFor(twoApproved, ['Hi-Tech']))
  assert.ok(canEditDriveFor(twoApproved, ['Hi-Tech', 'RGIB']))
  assert.ok(!canEditDriveFor(twoApproved, ['Hi-Tech', 'JU']))
  assert.ok(!canEditDriveFor(twoApproved, []))          // "every college" is special-only
  assert.ok(canEditDriveFor(special, []))
})

test('college admins: no pipeline edits, readiness posts for their colleges', () => {
  assert.ok(canManage(oneCollege, 'JU'))
  assert.ok(!canEditPipelineIn(oneCollege, 'JU'))
  assert.ok(!canEditDriveFor(oneCollege, ['JU']))
  assert.ok(canEditPostFor(oneCollege, ['JU']))
  assert.ok(!canEditPostFor(oneCollege, ['JU', 'RGIB']))
})
