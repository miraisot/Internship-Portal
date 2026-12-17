import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contactsToColumns, contactText, leadContacts, contactsSearchText } from './contacts.ts'

const c = (name: string, mobile = '', email = '', designation = '') => ({ name, designation, mobile, email })

test('form rows: first is the main contact, blank rows dropped, emails lowercased', () => {
  const cols = contactsToColumns([c(' Nirplita ', '7899453212', 'N@X.com', ' HR Head '), c(''), c('Ravi', '', '', 'TA lead')])
  assert.deepEqual(cols, { hr_name: 'Nirplita', hr_mobile: '7899453212', hr_email: 'n@x.com', hr_designation: 'HR Head', contacts: [c('Ravi', '', '', 'TA lead')] })
  assert.deepEqual(contactsToColumns([c('')]), { hr_name: '', hr_mobile: '', hr_email: '', hr_designation: '', contacts: [] })
})

test('a lead lists its main contact first; older leads without contacts still work', () => {
  const lead = { hr_name: 'Nirplita', hr_mobile: '1', hr_email: '', contacts: [c('Ravi', '2')] }
  assert.deepEqual(leadContacts(lead).map(x => x.name), ['Nirplita', 'Ravi'])
  assert.deepEqual(leadContacts({ hr_name: '', hr_mobile: '', hr_email: '' }), [])
  assert.match(contactsSearchText(lead), /ravi\s+2/)
})

test('contact text', () => {
  assert.equal(contactText(c('Ravi', '98', 'r@x.com', 'HR')), 'Ravi (HR) · 98 · r@x.com')
  assert.equal(contactText(c('', '98')), '98')
})

test('the main contact keeps its designation when saved and opened again', () => {
  const rows = [c('Asha', '98', 'a@x.com', 'HR Manager'), c('Ravi', '', '', 'TA lead')]
  assert.deepEqual(leadContacts(contactsToColumns(rows)), rows)
})
