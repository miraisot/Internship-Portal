// HR contacts of a lead: the first one lives in hr_name / hr_mobile / hr_email / hr_designation
// (older code, reports and search keep working); any more are in `contacts`.
import type { HrContact, HrLead } from './types.ts'

export const blankContact = (): HrContact => ({ name: '', designation: '', mobile: '', email: '' })

const filled = (c: HrContact) => !!(c.name.trim() || c.mobile.trim() || c.email.trim() || c.designation.trim())

/** Every contact of a lead, main contact first (empty ones left out). */
export function leadContacts(l: Pick<HrLead, 'hr_name' | 'hr_mobile' | 'hr_email' | 'hr_designation' | 'contacts'>): HrContact[] {
  const main: HrContact = { name: l.hr_name ?? '', designation: l.hr_designation ?? '', mobile: l.hr_mobile ?? '', email: l.hr_email ?? '' }
  return [main, ...(l.contacts ?? []).map(c => ({ ...blankContact(), ...c }))].filter(filled)
}

/** Form rows -> the columns to save. Blank rows are dropped; values trimmed, emails lowercased. */
export function contactsToColumns(rows: HrContact[]) {
  const clean = rows.map(c => ({ name: c.name.trim(), designation: c.designation.trim(), mobile: c.mobile.trim(), email: c.email.trim().toLowerCase() })).filter(filled)
  const [main = blankContact(), ...rest] = clean
  return { hr_name: main.name, hr_mobile: main.mobile, hr_email: main.email, hr_designation: main.designation, contacts: rest }
}

/** One contact as text: "Name (Designation) · mobile · email". */
export const contactText = (c: HrContact) =>
  [c.name ? (c.designation ? `${c.name} (${c.designation})` : c.name) : c.designation, c.mobile, c.email].filter(Boolean).join(' · ')

/** Lowercased text of every contact, for search boxes. */
export const contactsSearchText = (l: Pick<HrLead, 'hr_name' | 'hr_mobile' | 'hr_email' | 'hr_designation' | 'contacts'>) =>
  leadContacts(l).map(c => `${c.name} ${c.designation} ${c.mobile} ${c.email}`).join(' ').toLowerCase()
