import { test } from 'node:test'
import assert from 'node:assert/strict'
import { LEAD_IMPORT_HEADER, leadTemplateRow, notImportedRows, parseLeadDate, planLeads, type PlanOptions } from './leadImport.ts'
import type { HrLead } from './types.ts'

const opts = (o: Partial<PlanOptions> = {}): PlanOptions =>
  ({ existing: [], mine: ['Hi-Tech', 'RGIB', 'JU'], isSuper: true, defaultCampus: 'RGIB', today: '2026-12-17', ...o })
const H = ['Company name', 'HR name', 'Designation', 'Mobile', 'Email', 'College', 'Lead stage', 'Remark']
const old = { company: 'Acme Pvt. Ltd', hr_name: 'A', hr_mobile: '+91 98765 43210', hr_email: 'a@acme.com', contacts: [] } as unknown as HrLead

test('dates are day-first and never guessed', () => {
  assert.equal(parseLeadDate('05/12/2026'), '2026-12-05')
  assert.equal(parseLeadDate('5-Dec-26'), '2026-12-05')
  assert.equal(parseLeadDate('2026-12-05'), '2026-12-05')
  for (const t of ['12/17/2026', '31/02/2026', '17 Foo 2026', 'tomorrow', '46000']) assert.equal(parseLeadDate(t), undefined, t)
})

test('only a company name: the rest gets defaults', () => {
  const { leads } = planLeads([['Company'], ['Acme']], opts())
  assert.equal(leads[0].status, 'ready')
  assert.deepEqual(leads[0].lead, {
    campus: 'RGIB', campuses: ['RGIB'], work_mode: '', company: 'Acme', hr_name: '', hr_mobile: '', hr_email: '', contacts: [],
    address: '', lead_source: 'other', technology: '', coordinator: '', lead_stage: 'new', lead_date: '2026-12-17', next_follow_up: null, remark: '',
  })
})

test('the template example row is ignored', () => {
  const { leads } = planLeads([LEAD_IMPORT_HEADER, leadTemplateRow, ['Real Co']], opts())
  assert.deepEqual(leads.map(l => [l.lead.company, l.rows]), [['Real Co', [3]]])
  const filled = planLeads([LEAD_IMPORT_HEADER, ['Real Co', ...leadTemplateRow.slice(1)]], opts()).leads[0]
  assert.equal(filled.status, 'ready')
  assert.deepEqual(filled.lead.campuses, ['RGIB', 'JU'])
  assert.equal(filled.lead.next_follow_up, '2026-12-24')
})

test('rows of one company become one lead; nothing is dropped silently', () => {
  const { leads } = planLeads([H,
    ['Acme', 'Asha', 'HR Head', '9876543210', '', 'RGIB', 'New', 'first'],
    ['ACME ', 'Ravi', 'TA', '9876543211', '', 'JU', 'Contacted', 'second']], opts())
  assert.equal(leads.length, 1)
  const { lead, notes, rows } = leads[0]
  assert.deepEqual(rows, [2, 3])
  assert.equal(lead.hr_name, 'Asha')
  assert.deepEqual(lead.contacts.map(c => [c.name, c.designation]), [['Ravi', 'TA']])
  assert.deepEqual(lead.campuses, ['RGIB', 'JU'])
  assert.equal(lead.remark, "first\nsecond")
  assert.equal(lead.hr_designation, 'HR Head')
  assert.match(notes[0], /Row 3 has a different Lead stage/)
})

test('one bad row holds back its whole company', () => {
  const { leads } = planLeads([H, ['Acme', 'A', '', '9876543210'], ['Acme', 'B', '', '9.87E+09'], ['Beta', 'C', '', '9876543212']], opts())
  assert.deepEqual(leads.map(l => l.status), ['error', 'ready'])
  assert.match(leads[0].reasons[0], /Row 3: Mobile/)
})

test('existing leads: same contact is a duplicate, another contact is for the admin to check', () => {
  const st = (row: string[]) => planLeads([H, row], opts({ existing: [old] })).leads[0].status
  assert.equal(st(['ACME Pvt Ltd', 'A', '', '9876543210']), 'duplicate')
  assert.equal(st(['Acme Pvt Ltd', 'A', '', '', 'A@ACME.com']), 'duplicate')
  assert.equal(st(['Acme Pvt Ltd', 'B', '', '9999999999']), 'check')
  assert.equal(st(['Acme Pvt Ltd']), 'check')
  assert.equal(st(['Other Co', 'A', '', '9876543210']), 'ready')
})

test('colleges: typos are errors, outside ones need "Other:", own colleges only', () => {
  const one = (college: string, o: Partial<PlanOptions> = {}) => planLeads([H, ['Acme', '', '', '', '', college], ['Beta']], opts(o)).leads
  assert.equal(one('RGBI')[0].status, 'error')
  const [a, b] = one('hi tech, Other: ABC College, Pune')
  assert.equal(a.lead.other_college, 'ABC College, Pune')
  assert.equal(b.lead.other_college, '', 'every lead has the same columns')
  assert.equal(one('JU', { mine: ['RGIB'], isSuper: false })[0].status, 'error')
  assert.equal(one('Other: ABC', { mine: ['RGIB'], isSuper: false })[0].status, 'error')
  assert.equal(one('', { defaultCampus: '' })[0].status, 'error')
})

test('sheet problems', () => {
  assert.match(planLeads([['Name'], ['x']], opts()).error!, /Company name/)
  assert.match(planLeads([H], opts()).error!, /no data rows/)
  assert.match(planLeads([H, ...Array.from({ length: 501 }, (_, i) => [`C${i}`])], opts()).error!, /limit is 500/)
  assert.deepEqual(planLeads([['Company', 'Salary'], ['x', '5']], opts()).ignoredColumns, ['Salary'])
})

test('rows not imported keep their original cells and can be uploaded again', () => {
  const t = [['Company', 'Salary'], ['A', '5'], ['B', '6']]
  const out = notImportedRows(t, [{ rows: [3], reason: 'why' }])
  assert.deepEqual(out, { header: ['Company', 'Salary', 'Reason not imported'], rows: [['B', '6', 'why']] })
  assert.deepEqual(planLeads([out.header, ...out.rows], opts()).ignoredColumns, ['Salary'])
})
