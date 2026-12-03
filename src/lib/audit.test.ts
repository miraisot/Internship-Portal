import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describe as desc, rowName, friendlyDbError, type AuditRow } from './audit.ts'

const row = (p: Partial<AuditRow>): AuditRow => ({ id: 1, at: '', actor_email: 'a@x.org', table_name: 'ip_companies', row_id: 'r', ref_id: null, action: 'update', changes: {}, ...p })

test('update lists each changed field', () => {
  assert.deepEqual(desc(row({ changes: { stage: ['no_response', 'hiring'], next_follow_up: [null, '2026-12-10'] } })),
    ['stage: no_response → hiring', 'next follow up: — → 2026-12-10'])
})
test('insert and delete read as a sentence', () => {
  assert.deepEqual(desc(row({ action: 'delete', table_name: 'ip_company_contacts', changes: { name: 'Rohan' } })), ['Contact deleted'])
})
test('row name prefers name, then role, then email', () => {
  assert.equal(rowName(row({ action: 'insert', changes: { name: 'Nimbus' } })), 'Nimbus')
  assert.equal(rowName(row({ table_name: 'ip_positions', action: 'insert', changes: { role: 'Intern' } })), 'Intern')
  assert.equal(rowName(row({ changes: { name: ['Old', 'New'] } })), 'New')
})
test('friendly errors', () => {
  assert.match(friendlyDbError('duplicate key value violates unique constraint "ip_company_contacts_email_uniq"'), /already listed/)
  assert.match(friendlyDbError('new row violates check constraint "ip_company_contacts_phone_check"'), /Phone/)
})
