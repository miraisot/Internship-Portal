import { test } from 'node:test'
import assert from 'node:assert/strict'
import { byCoordinator, hasReached, leadSaveError, leadsWithDrive, milestoneCounts } from './leadOverview.ts'
import { LEAD_STAGE_LABELS, type LeadStage } from './types.ts'

const lead = (id: string, lead_stage: LeadStage, coordinator = '') => ({ id, lead_stage, coordinator })
const none = new Set<string>()

test('each milestone counts leads at it or further', () => {
  const leads = (Object.keys(LEAD_STAGE_LABELS) as LeadStage[]).map(s => lead(s, s))
  assert.deepEqual(milestoneCounts(leads, none).map(x => x.count), [10, 6, 5, 4, 3])
})

test('a closed lead counts as contacted only, unless a drive came from it', () => {
  const l = lead('a', 'closed')
  assert.equal(hasReached(l, 'contacted', none), true)
  assert.equal(hasReached(l, 'jd', none), false)
  assert.equal(hasReached(l, 'drive', leadsWithDrive([{ hr_lead_id: 'a' }, { hr_lead_id: null }, {}])), true)
})

test('coordinators: busiest first, unassigned last', () => {
  const rows = byCoordinator([lead('1', 'new'), lead('2', 'new'), lead('3', 'jd_received', 'Asha '), lead('4', 'campus_drive', 'Asha'), lead('5', 'new', 'Ravi')], none)
  assert.deepEqual(rows, [{ name: 'Asha', total: 2, jd: 2, drive: 1 }, { name: 'Ravi', total: 1, jd: 0, drive: 0 }, { name: '', total: 2, jd: 0, drive: 0 }])
})

test('only the missing-stage database error is reworded', () => {
  assert.match(leadSaveError('violates check constraint "ip_hr_leads_lead_stage_check"'), /db:apply/)
  assert.equal(leadSaveError('network down'), 'network down')
})
