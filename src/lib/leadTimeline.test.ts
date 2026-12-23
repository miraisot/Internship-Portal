import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildTimeline, changeLines, lastLogs, logSaveError } from './leadTimeline.ts'
import type { AuditEntry, HrLead, LeadLog, Position } from './types.ts'

const lead = { id: 'l1', created_at: '2026-12-01T00:00:00Z' } as HrLead
const log = (id: string, happened_at: string, created_at = happened_at, lead_id = 'l1'): LeadLog =>
  ({ id, lead_id, kind: 'call', outcome: 'connected', contact: 'Asha', note: 'JD by Friday', happened_at, created_by: 'u', by_name: 'Test', created_at })
const audit = (id: number, at: string, action: AuditEntry['action'], changes: Record<string, unknown>) =>
  ({ id, at, action, actor_email: 'a@x.in', entity: 'hr_leads', entity_id: 'l1', changes }) as unknown as AuditEntry
const stage = { lead_stage: { from: 'new', to: 'contacted' } }

test('newest first, with the lead being added at the end', () => {
  const t = buildTimeline(lead, [log('g', '2026-12-03T10:00:00Z')],
    [audit(1, '2026-12-01T00:00:00Z', 'insert', { remark: 'Met at a fair' }), audit(2, '2026-12-05T00:00:00Z', 'update', stage)],
    [{ id: 'p', role: 'Intern', created_at: '2026-12-04T00:00:00Z' } as Position])
  assert.deepEqual(t.map(x => x.type), ['change', 'drive', 'log', 'created'])
  assert.deepEqual(t[0].changes, ['Stage: New → Contacted'])
  assert.equal(t[3].note, 'Met at a fair')
})
test('a change saved with a log entry shows inside it, even when the call is dated earlier', () => {
  const t = buildTimeline(lead, [log('g', '2026-12-02T10:00:00Z', '2026-12-03T10:00:00.123+00:00')], [audit(2, '2026-12-03T10:00:00.123Z', 'update', stage)], [])
  assert.deepEqual(t.map(x => [x.type, x.changes]), [['log', ['Stage: New → Contacted']], ['created', []]])
})
test('change lines are readable and skip internal columns', () => {
  assert.deepEqual(changeLines({ next_follow_up: { from: null, to: '2026-12-10' }, remark: { from: 'a', to: 'b' }, campus: { from: 'JU', to: 'RGIB' } }),
    ['Next follow-up: — → 2026-12-10', 'Remark edited'])
})
test('last communication per lead', () => {
  const m = lastLogs([log('a', '2026-12-02T10:00:00Z'), log('b', '2026-12-04T10:00:00Z'), log('c', '2026-12-01T10:00:00Z', undefined, 'l2')])
  assert.deepEqual([m.get('l1')?.id, m.get('l2')?.id], ['b', 'c'])
})
test('missing table gives a clear message; other errors pass through', () => {
  assert.match(logSaveError('Could not find the function public.ip_log_lead(...) in the schema cache'), /database update/)
  assert.equal(logSaveError("You can't change this lead"), "You can't change this lead")
})
