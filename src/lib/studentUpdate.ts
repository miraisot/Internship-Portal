// Update existing student records by UID (Student ID) from a CSV / Excel sheet.
// Safety rules: only columns that are in the sheet change, a blank cell never
// clears a value, nothing is inserted or deleted, and every record carrying
// the UID gets the same values (a student may have records under several
// emails). Pure: no Supabase, no React.
import { CAMPUSES, type Campus, type StudentRecord } from './types.ts'

const norm = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')
const nameKey = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z]/g, '')
const cell = (v: unknown) => (v instanceof Date ? (isNaN(v.getTime()) ? '' : v.toISOString().slice(0, 10)) : String(v ?? '').trim())

/** Fields this update may change, with the headers accepted for them. */
const FIELDS = {
  attendance_pct: { label: 'Attendance %', aliases: ['attendancepct', 'attendance', 'attendancepercent', 'attendancepercentage'], kind: 'num', min: 0, max: 100 },
  cgpa: { label: 'CGPA', aliases: ['cgpa'], kind: 'num', min: 0, max: 10 },
  last_sem_sgpa: { label: 'Last-semester SGPA', aliases: ['lastsemsgpa', 'sgpa', 'lastsemestersgpa'], kind: 'num', min: 0, max: 10 },
  backlogs: { label: 'Backlogs', aliases: ['backlogs', 'backlog', 'utbacklogs'], kind: 'int', min: 0, max: 99 },
  year: { label: 'Year', aliases: ['year', 'currentyear', 'studyyear'], kind: 'int', min: 1, max: 5 },
  semester: { label: 'Semester', aliases: ['semester', 'sem', 'currentsemester'], kind: 'int', min: 1, max: 12 },
  branch: { label: 'Branch', aliases: ['branch', 'department', 'dept', 'program', 'course'], kind: 'text' },
  last_cheating_date: { label: 'Last cheating date', aliases: ['lastcheatingdate', 'cheatingdate'], kind: 'date' },
  last_disciplinary_date: { label: 'Last disciplinary date', aliases: ['lastdisciplinarydate', 'disciplinarydate'], kind: 'date' },
} as const
export type Field = keyof typeof FIELDS
export const FIELD_LABELS = Object.fromEntries(Object.entries(FIELDS).map(([k, v]) => [k, v.label])) as Record<Field, string>
const UID = ['uid', 'studentid', 'rollno', 'rollnumber', 'universityid', 'enrollmentno', 'enrolmentno']
/** Only used to check that the right student is matched; never saved by this update. */
const CHECK = { name: ['name', 'student', 'studentname', 'fullname'], campus: ['campus', 'college', 'collegename'] }

type Value = string | number
export type UidStatus = 'update' | 'same' | 'check' | 'not_found' | 'error'
export interface UidChange { field: Field; from: Value | null; to: Value }
export interface UidRow {
  uid: string
  line: number
  status: UidStatus
  reasons: string[]
  /** Records that will get the values (every record with this UID the admin may edit) */
  emails: string[]
  name: string
  campus: string
  changes: UidChange[]
  /** Exactly what is sent; empty when nothing changes */
  set: Partial<Record<Field, Value>>
}
export interface UidPlan { error: string | null; fields: Field[]; ignoredColumns: string[]; rows: UidRow[] }

function parse(field: Field, text: string): Value | undefined {
  const f = FIELDS[field]
  if (f.kind === 'text') return text
  if (f.kind === 'date') {
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/), dmy = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
    const [y, m, d] = iso ? [+iso[1], +iso[2], +iso[3]] : dmy ? [+dmy[3], +dmy[2], +dmy[1]] : [0, 0, 0]
    const t = new Date(Date.UTC(y, m - 1, d))
    return y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : undefined
  }
  const n = Number(text.replace(/%$/, '').trim())
  if (!Number.isFinite(n) || n < f.min || n > f.max || (f.kind === 'int' && !Number.isInteger(n))) return undefined
  return n
}
const range = (f: Field) => { const x = FIELDS[f] as { min?: number; max?: number }; return x.max != null ? ` (${x.min}–${x.max})` : '' }
const same = (a: unknown, b: Value) => (typeof b === 'number' ? a != null && Number(a) === b : String(a ?? '') === b)

export function planUidUpdate(table: unknown[][], records: StudentRecord[], o: { mine: readonly Campus[]; isSuper: boolean }): UidPlan {
  const fail = (error: string): UidPlan => ({ error, fields: [], ignoredColumns: [], rows: [] })
  const head = (table[0] ?? []).map(cell), keys = head.map(norm)
  const find = (aliases: readonly string[]) => keys.findIndex(k => !!k && aliases.includes(k))
  const uidAt = find(UID)
  if (uidAt < 0) return fail('No "Student ID" or "uid" column found. The first row must be the column names.')
  const at = Object.fromEntries((Object.keys(FIELDS) as Field[]).map(f => [f, find(FIELDS[f].aliases)])) as Record<Field, number>
  const fields = (Object.keys(at) as Field[]).filter(f => at[f] >= 0)
  if (!fields.length) return fail(`No column to update. Use one of: ${Object.values(FIELD_LABELS).join(', ')}.`)
  const nameAt = find(CHECK.name), campusAt = find(CHECK.campus)
  const used = new Set([uidAt, nameAt, campusAt, ...fields.map(f => at[f])])
  const ignoredColumns = head.filter((h, i) => h && !used.has(i) && !['#', 'sno', 'srno', 'serialno'].includes(norm(h) || h))

  const byUid = new Map<string, StudentRecord[]>()
  for (const r of records) { const u = r.uid?.trim(); if (u) byUid.set(u, [...(byUid.get(u) ?? []), r]) }
  const seen = new Map<string, number>()
  const rows: UidRow[] = []
  table.slice(1).forEach((raw, i) => {
    const line = i + 2, get = (k: number) => (k < 0 ? '' : cell(raw[k]))
    if (!raw.some(v => cell(v))) return
    const uid = get(uidAt).replace(/\.0+$/, '')
    const row: UidRow = { uid, line, status: 'update', reasons: [], emails: [], name: get(nameAt), campus: get(campusAt), changes: [], set: {} }
    rows.push(row)
    // Never downgrades: error > not_found > check
    const stop = (status: UidStatus, reason: string) => { if (row.status !== 'error') row.status = status; row.reasons.push(reason) }
    if (!uid) return stop('error', 'Student ID is empty.')
    if (seen.has(uid)) return stop('error', `Student ID ${uid} is also on row ${seen.get(uid)}. Keep one row per student.`)
    seen.set(uid, line)

    for (const f of fields) {
      const text = get(at[f])
      if (!text) continue
      const v = parse(f, text)
      if (v === undefined) stop('error', `${FIELD_LABELS[f]} "${text}" is not valid${range(f)}.`)
      else row.set[f] = v
    }
    let recs = byUid.get(uid) ?? []
    // With a college in the sheet, only that college's records count: the same ID can be another student elsewhere
    if (row.campus) {
      const c = CAMPUSES.find(x => norm(x) === norm(row.campus))
      if (!c) return stop('error', `Unknown college "${row.campus}".`)
      const elsewhere = recs.filter(r => r.campus !== c)
      recs = recs.filter(r => r.campus === c)
      if (elsewhere.length) row.reasons.push(`Not changed: ${elsewhere.length} record(s) with this Student ID in ${[...new Set(elsewhere.map(r => r.campus ?? 'no college'))].join(', ')}.`)
    }
    if (!recs.length) return stop('not_found', `No ${row.campus ? `${row.campus} ` : ''}student with Student ID ${uid}. Add them with the email import first.`)
    row.name ||= recs[0].name ?? ''
    const notMine = recs.filter(r => !o.isSuper && !(r.campus && (o.mine as string[]).includes(r.campus)))
    if (notMine.length) stop('error', `Student ID ${uid} belongs to a college you don't manage.`)
    const sheetName = nameKey(get(nameAt))
    const others = sheetName ? recs.filter(r => nameKey(r.name) !== sheetName) : []
    if (others.length) stop('check', `The portal has "${others.map(r => r.name || 'no name').join('", "')}" for Student ID ${uid}, not "${get(nameAt)}". Tick only if it is the same student.`)
    if (recs.length > 1) row.reasons.push(`${recs.length} records (emails) have this Student ID; all get the same values.`)
    if (row.status === 'error') return

    row.emails = recs.map(r => r.email)
    for (const f of Object.keys(row.set) as Field[]) {
      const to = row.set[f]!
      const differ = recs.filter(r => !same(r[f], to))
      if (!differ.length) { delete row.set[f]; continue }
      row.changes.push({ field: f, from: (differ[0][f] ?? null) as Value | null, to })
    }
    if (row.status === 'update' && !row.changes.length) row.status = 'same'
  })
  if (!rows.length) return fail('The sheet has no data rows.')
  return { error: null, fields, ignoredColumns, rows }
}

/** The values as they are now, for every record about to change: saved before the update as a copy. */
export function beforeCopy(rows: UidRow[], records: StudentRecord[], fields: Field[]): { header: string[]; rows: Array<Array<Value | null>> } {
  const emails = new Set(rows.flatMap(r => r.emails))
  return {
    header: ['email', 'uid', 'name', 'campus', ...fields],
    rows: records.filter(r => emails.has(r.email)).map(r => [r.email, r.uid, r.name, r.campus, ...fields.map(f => (r[f] ?? null) as Value | null)]),
  }
}
