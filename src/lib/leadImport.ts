// HR leads from a CSV / Excel sheet -> a plan of what would be added. Nothing is
// saved here and the plan only ever holds NEW leads: an existing lead is never
// changed. Pure: no Supabase, no React.
import { blankContact, contactsToColumns, leadContacts } from './contacts.ts'
import { collegesToColumns } from './leads.ts'
import {
  CAMPUSES, LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, TECHNOLOGIES, WORK_MODE_LABELS,
  type Campus, type HrContact, type HrLead, type LeadSource, type LeadStage, type WorkMode,
} from './types.ts'

export const MAX_IMPORT_ROWS = 500
/** The database allows 20 contacts after the main one. */
const MAX_CONTACTS = 21
const EXAMPLE_COMPANY = 'Example Company (this row is ignored)'

const COLUMNS = {
  company: ['Company name', 'company', 'organisation', 'organization', 'nameofcompany'],
  address: ['Address', 'companyaddress', 'location', 'companylocation', 'companyaddresslocation', 'city'],
  hr_name: ['HR name', 'hr', 'hrcontactperson', 'contactperson', 'contactname', 'hrcontactpersonmain', 'hrcontact'],
  designation: ['Designation', 'hrdesignation', 'position', 'jobtitle'],
  mobile: ['Mobile', 'mobilenumber', 'mobileno', 'phone', 'phonenumber', 'phoneno', 'contactnumber', 'contactno', 'hrmobile', 'hrphone'],
  email: ['Email', 'emailid', 'emailaddress', 'mail', 'mailid', 'hremail'],
  source: ['Lead source', 'source'],
  technology: ['Technology', 'domain', 'technologydomain', 'tech'],
  coordinator: ['Coordinator', 'placementcoordinator', 'coordinatorname'],
  stage: ['Lead stage', 'stage', 'status', 'leadstatus'],
  lead_date: ['Lead date', 'date', 'calldate'],
  follow_up: ['Next follow-up', 'followup', 'followupdate', 'nextfollowupdate'],
  college: ['College', 'colleges', 'campus', 'collegename'],
  mode: ['Mode', 'workmode'],
  remark: ['Remark', 'remarks', 'initialremark', 'notes', 'comment', 'comments'],
} as const
type Col = keyof typeof COLUMNS
const COLS = Object.keys(COLUMNS) as Col[]
export const LEAD_IMPORT_HEADER = COLS.map(c => COLUMNS[c][0] as string)
/** Column added to the "rows not imported" download; ignored when that file is uploaded again. */
export const REASON_HEADER = 'Reason not imported'

export const leadTemplateRow = [
  EXAMPLE_COMPANY, 'Noida, Sector 62', 'Asha Verma', 'HR Manager', '9876543210', 'asha@example.com', 'LinkedIn',
  'Full Stack Java', 'Coordinator name', 'New', '17-Dec-2026', '24-Dec-2026', 'RGIB, JU', 'Hybrid', 'First call done',
]

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const companyKey = (v: string) => norm(v) || v.trim().toLowerCase()
const phoneKey = (v: string) => v.replace(/\D/g, '').slice(-10)
const emailKey = (v: string) => v.trim().toLowerCase()

/** Cell as text. Real Excel dates become yyyy-mm-dd; the ' our own downloads put before a formula sign is removed. */
export function cellText(v: unknown): string {
  if (v instanceof Date) return isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)
  return String(v ?? '').trim().replace(/^'(?=[=+\-@])/, '')
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Day-first date -> yyyy-mm-dd; undefined when it is not a real date (never guessed). */
export function parseLeadDate(text: string): string | undefined {
  let y: number, m: number, d: number
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
  const dmy = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/)
  const named = text.match(/^(\d{1,2})[\s/-]*([a-z]{3,9})\.?[\s,/-]*(\d{4}|\d{2})$/i)
  if (iso) [y, m, d] = [+iso[1], +iso[2], +iso[3]]
  else if (dmy) [y, m, d] = [+dmy[3], +dmy[2], +dmy[1]]
  else if (named) [y, m, d] = [+named[3], MONTHS.indexOf(named[2].slice(0, 3).toLowerCase()) + 1, +named[1]]
  else return undefined
  if (y < 100) y += 2000
  const t = new Date(Date.UTC(y, m - 1, d))
  if (y < 2000 || y > 2100 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return undefined
  return t.toISOString().slice(0, 10)
}

/** Label or key ("Follow-up", "follow_up", "followup") -> key. */
const pick = <K extends string>(labels: Record<K, string>, text: string): K | undefined =>
  (Object.keys(labels) as K[]).find(k => norm(k) === norm(text) || norm(labels[k]) === norm(text))

/** "RGIB, JU, Other: ABC College" -> colleges. An unknown name is reported, so a typo is not saved as an outside college. */
function parseColleges(text: string): { picked: Campus[]; other: string; unknown: string[] } {
  const [inside, ...rest] = text.split(/\bothers?\s*:/i)
  const picked: Campus[] = [], unknown: string[] = []
  for (const part of inside.split(/[,;/&|\n]/).map(s => s.trim()).filter(Boolean)) {
    const c = CAMPUSES.find(x => norm(x) === norm(part))
    if (!c) unknown.push(part); else if (!picked.includes(c)) picked.push(c)
  }
  return { picked, other: rest.join(' ').trim(), unknown }
}

/** Exactly what is inserted. Every lead has every column: a bulk insert fills a missing one with null. */
export interface NewLead {
  campus: Campus | null; campuses: Campus[]; other_college?: string; work_mode: WorkMode | ''
  company: string; hr_name: string; hr_mobile: string; hr_email: string; hr_designation?: string; contacts: HrContact[]
  address: string; lead_source: LeadSource; technology: string; coordinator: string; lead_stage: LeadStage
  lead_date: string; next_follow_up: string | null; remark: string
}
/** ready = will be added; check = same company already there, admin decides; duplicate / error = never added. */
export type PlanStatus = 'ready' | 'check' | 'duplicate' | 'error'
export interface PlannedLead {
  key: string
  status: PlanStatus
  /** Row numbers in the sheet (several when the company is listed more than once) */
  rows: number[]
  reasons: string[]
  /** Things worth knowing that don't stop the import */
  notes: string[]
  lead: NewLead
}
export interface LeadPlan { error: string | null; leads: PlannedLead[]; ignoredColumns: string[] }
export interface PlanOptions {
  existing: HrLead[]
  /** Colleges this admin may add leads for */
  mine: readonly Campus[]
  isSuper: boolean
  /** Used where the College cell is empty */
  defaultCampus: Campus | ''
  today: string
}

interface Row { line: number; v: Record<Col, string> }

export function planLeads(table: unknown[][], o: PlanOptions): LeadPlan {
  const fail = (error: string): LeadPlan => ({ error, leads: [], ignoredColumns: [] })
  const head = table[0] ?? []
  const header = head.map(norm)
  const idx = Object.fromEntries(COLS.map(c => [c, header.findIndex(h => !!h && COLUMNS[c].some(a => norm(a) === h))])) as Record<Col, number>
  if (idx.company < 0) return fail('No "Company name" column found. The first row of the sheet must be the column names.')
  const used = new Set(Object.values(idx))
  const ignoredColumns = head.map(cellText).filter((h, i) => h && !used.has(i) && norm(h) !== norm(REASON_HEADER))

  const rows: Row[] = []
  table.slice(1).forEach((r, i) => {
    if (!r.some(c => cellText(c))) return
    const v = Object.fromEntries(COLS.map(c => [c, idx[c] < 0 ? '' : cellText(r[idx[c]])])) as Record<Col, string>
    if (v.company !== EXAMPLE_COMPANY) rows.push({ line: i + 2, v })
  })
  if (!rows.length) return fail('The sheet has no data rows.')
  if (rows.length > MAX_IMPORT_ROWS) return fail(`The sheet has ${rows.length} rows; the limit is ${MAX_IMPORT_ROWS}. Split it into smaller files.`)

  // Rows of the same company become one lead with several contacts
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    const key = r.v.company ? companyKey(r.v.company) : `row-${r.line}`
    groups.set(key, [...(groups.get(key) ?? []), r])
  }
  const existing = new Map<string, HrLead[]>()
  for (const l of o.existing) existing.set(companyKey(l.company), [...(existing.get(companyKey(l.company)) ?? []), l])

  const leads = [...groups].map(([key, g]) => planOne(key, g, existing.get(key) ?? [], o))
  // Only sent when some lead uses them (as in the form), but then for every lead
  if (leads.some(l => l.lead.other_college)) leads.forEach(l => { l.lead.other_college ??= '' })
  if (leads.some(l => l.lead.hr_designation)) leads.forEach(l => { l.lead.hr_designation ??= '' })
  return { error: null, leads, ignoredColumns }
}

function planOne(key: string, g: Row[], existing: HrLead[], o: PlanOptions): PlannedLead {
  const errors: string[] = [], notes: string[] = []
  const many = g.length > 1
  const bad = (r: Row, msg: string) => errors.push(many ? `Row ${r.line}: ${msg}` : msg)

  /** The first filled cell of the group; a different value further down is noted, not lost silently. */
  function value<T>(col: Col, parse: (text: string) => T | undefined, problem: (text: string) => string): T | undefined {
    let first: { line: number; v: T } | undefined
    for (const r of g) {
      if (!r.v[col]) continue
      const v = parse(r.v[col])
      if (v === undefined) bad(r, problem(r.v[col]))
      else if (!first) first = { line: r.line, v }
      else if (v !== first.v) notes.push(`Row ${r.line} has a different ${COLUMNS[col][0]} ("${r.v[col]}"); row ${first.line} is used.`)
    }
    return first?.v
  }
  const list = (l: Record<string, string>) => Object.values(l).join(', ')
  const asIs = (s: string) => s
  const none = () => ''

  if (!g[0].v.company) errors.push('Company name is missing.')
  for (const r of g) if (COLS.some(c => r.v[c].includes('�'))) bad(r, 'Some letters could not be read. Save the file as "CSV UTF-8" or as Excel (.xlsx).')

  const contacts: HrContact[] = []
  for (const r of g) {
    const c = { ...blankContact(), name: r.v.hr_name, designation: r.v.designation, mobile: r.v.mobile, email: emailKey(r.v.email) }
    const digits = c.mobile.replace(/\D/g, '').length
    if (c.mobile && (!/^\+?[0-9][0-9\s-]{8,16}$/.test(c.mobile) || digits < 10 || digits > 15)) bad(r, `Mobile number "${c.mobile}" should be one 10 digit number (a +country code is fine).`)
    if (c.email && !/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(c.email)) bad(r, `"${c.email}" is not one email address.`)
    if (!(c.name || c.designation || c.mobile || c.email)) continue
    if (contacts.some(x => x.name === c.name && x.designation === c.designation && phoneKey(x.mobile) === phoneKey(c.mobile) && x.email === c.email)) continue
    contacts.push(c)
  }
  if (contacts.length > MAX_CONTACTS) errors.push(`${contacts.length} contacts; a lead can have at most ${MAX_CONTACTS}.`)

  const picked: Campus[] = []
  let other = ''
  for (const r of g) {
    if (!r.v.college) continue
    const c = parseColleges(r.v.college)
    if (c.unknown.length) bad(r, `Unknown college "${c.unknown.join(', ')}". Use ${CAMPUSES.join(', ')}, or "Other: name" for an outside college.`)
    for (const x of c.picked) if (!picked.includes(x)) picked.push(x)
    if (c.other && other && c.other !== other) bad(r, 'Only one outside college can be saved for a company.')
    other ||= c.other
  }
  if (other.length > 120) errors.push('The outside college name is too long (120 letters at most).')
  if (!picked.length && !other && !g.some(r => r.v.college)) {
    if (o.defaultCampus) picked.push(o.defaultCampus)
    else errors.push('College is empty. Fill it in, or choose a college for empty cells above.')
  }
  const notMine = picked.filter(c => !o.mine.includes(c))
  if (notMine.length) errors.push(`You can't add leads for ${notMine.join(', ')}.`)
  const { other_college, ...colleges } = collegesToColumns(picked, other || null, o.mine)
  if (!o.isSuper && !colleges.campus && other) errors.push('Add one of your own colleges too, so you can still open this lead.')

  const notDate = (t: string) => `"${t}" is not a date. Use day-month-year, e.g. 17-12-2026.`
  const leadDate = value('lead_date', parseLeadDate, notDate)
  const followUp = value('follow_up', parseLeadDate, notDate)
  const source = value('source', t => pick(LEAD_SOURCE_LABELS, t), t => `Unknown lead source "${t}". Use ${list(LEAD_SOURCE_LABELS)}.`)
  const stage = value('stage', t => pick(LEAD_STAGE_LABELS, t), t => `Unknown lead stage "${t}". Use ${list(LEAD_STAGE_LABELS)}.`)
  const mode = value('mode', t => pick(WORK_MODE_LABELS, t), t => `Unknown mode "${t}". Use ${list(WORK_MODE_LABELS)}.`)

  const remarks = [...new Set(g.map(r => r.v.remark).filter(Boolean))]
  const { hr_designation, ...contactCols } = contactsToColumns(contacts)

  const lead: NewLead = {
    ...colleges, ...(other_college ? { other_college } : {}), work_mode: mode ?? '',
    company: g[0].v.company, ...contactCols, ...(hr_designation ? { hr_designation } : {}),
    address: value('address', asIs, none) ?? '', lead_source: source ?? 'other',
    technology: value('technology', t => TECHNOLOGIES.find(x => norm(x) === norm(t)) ?? t, none) ?? '',
    coordinator: value('coordinator', asIs, none) ?? '', lead_stage: stage ?? 'new',
    lead_date: leadDate ?? o.today, next_follow_up: followUp ?? null, remark: remarks.join('\n'),
  }
  const planned = { key, rows: g.map(r => r.line), notes, lead }
  if (errors.length) return { ...planned, status: 'error', reasons: errors }

  if (existing.length) {
    const old = existing.flatMap(leadContacts)
    const known = (c: HrContact) => old.some(x => (!!phoneKey(c.mobile) && phoneKey(x.mobile) === phoneKey(c.mobile)) || (!!c.email && emailKey(x.email) === c.email))
    const fresh = contacts.filter(c => !known(c))
    if (contacts.length && !fresh.length) return { ...planned, status: 'duplicate', reasons: ['This company and contact are already in HR Call Details.'] }
    return { ...planned, status: 'check', reasons: [contacts.length > fresh.length
      ? `This company is already there with some of these contacts. New: ${fresh.map(c => c.name || c.mobile || c.email || c.designation).join(', ')}.`
      : 'This company is already in HR Call Details. Tick to add it as a separate lead.'] }
  }
  return { ...planned, status: 'ready', reasons: [] }
}

/** The original rows that were not imported, with the reason, ready to fix and upload again. */
export function notImportedRows(table: unknown[][], skipped: { rows: number[]; reason: string }[]): { header: string[]; rows: string[][] } {
  const head = (table[0] ?? []).map(cellText)
  const keep = head.map((h, i) => (norm(h) === norm(REASON_HEADER) ? -1 : i)).filter(i => i >= 0)
  const rows = skipped.flatMap(s => s.rows.map(line => ({ line, reason: s.reason }))).sort((a, b) => a.line - b.line)
  return {
    header: [...keep.map(i => head[i]), REASON_HEADER],
    rows: rows.map(({ line, reason }) => [...keep.map(i => cellText(table[line - 1]?.[i])), reason]),
  }
}
