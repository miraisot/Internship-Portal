import { test } from 'node:test'
import assert from 'node:assert/strict'
import { defaultFollowUp, followUpState, isOpenStage, localIso } from './crm.ts'

const now = new Date(2026, 11, 3, 22, 30) // 3 Dec 2026, late evening local time

test('localIso keeps the local date', () => assert.equal(localIso(now), '2026-12-03'))

test('no response → follow up in 3 days', () => assert.equal(defaultFollowUp('no_response', now), '2026-12-06'))
test('call back later → 1 month', () => assert.equal(defaultFollowUp('call_back', now), '2027-01-03'))
test('not hiring → 3 months', () => assert.equal(defaultFollowUp('not_hiring', now), '2027-03-03'))
test('hired and closed have no follow-up', () => {
  assert.equal(defaultFollowUp('hired', now), null)
  assert.equal(defaultFollowUp('closed', now), null)
})

test('follow-up states', () => {
  assert.equal(followUpState(null, now), null)
  assert.equal(followUpState('2026-12-01', now), 'overdue')
  assert.equal(followUpState('2026-12-03', now), 'today')
  assert.equal(followUpState('2026-12-10', now), 'soon')
  assert.equal(followUpState('2026-12-11', now), 'later')
})

test('open stages', () => {
  assert.equal(isOpenStage('call_back'), true)
  assert.equal(isOpenStage('hired'), false)
})
