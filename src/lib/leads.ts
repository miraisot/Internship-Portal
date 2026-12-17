// Colleges of an HR lead: the main one is in `campus` (it decides who may edit),
// all of them in `campuses`, and one outside the portal in `other_college`.
import type { Campus, HrLead } from './types.ts'

type LeadCollegeCols = Pick<HrLead, 'campus' | 'campuses' | 'other_college'>

/** Every portal college of a lead, main one first. Works before the database update too. */
export function leadColleges(l: LeadCollegeCols): Campus[] {
  const list = l.campuses ?? []
  return l.campus ? [l.campus, ...list.filter(c => c !== l.campus)] : list
}

/** All colleges as text, the outside one last: "Hi-Tech, RGIB, ABC College". */
export const leadCollegeText = (l: LeadCollegeCols) =>
  [...leadColleges(l), l.other_college?.trim() ?? ''].filter(Boolean).join(', ')

/** Does the lead belong in the current college view? A lead with only an outside college shows under "All colleges". */
export function leadInView(l: LeadCollegeCols, inView: (c: string | null) => boolean): boolean {
  const list = leadColleges(l)
  return list.length ? list.some(c => inView(c)) : inView(null)
}

/**
 * Form choices -> the columns to save. `mine` = the colleges the admin manages:
 * the main college is the first picked one among them, so they can still edit
 * the lead afterwards. `other` is null when "Others" is not ticked.
 */
export function collegesToColumns(picked: Campus[], other: string | null, mine: readonly Campus[]) {
  const main = picked.find(c => mine.includes(c)) ?? null
  return {
    campus: main,
    campuses: main ? [main, ...picked.filter(c => c !== main)] : picked,
    other_college: other?.trim() ?? '',
  }
}
