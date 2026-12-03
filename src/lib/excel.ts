// Parse the student sheet (.xlsx or .csv) into ip_student_records rows.
// Headers are matched loosely ("Attendance %", "attendance_pct", "Attendance"
// all work) so admins can export straight from their existing sheet.
import readXlsxFile from 'read-excel-file'
import { CAMPUSES, type Campus, type StudentRecord } from './types'

export const TEMPLATE_COLUMNS = [
  'email', 'name', 'uid', 'year', 'attendance_pct', 'cgpa', 'last_sem_sgpa',
  'backlogs', 'last_cheating_date', 'last_disciplinary_date', 'campus',
] as const
type Col = typeof TEMPLATE_COLUMNS[number]

const ALIASES: Record<Col, string[]> = {
  email: ['email', 'emailid', 'mail', 'studentemail'],
  name: ['name', 'fullname', 'studentname'],
  uid: ['uid', 'rollno', 'rollnumber', 'universityid', 'id'],
  year: ['year', 'currentyear', 'studyyear'],
  attendance_pct: ['attendancepct', 'attendance', 'attendancepercent', 'mtattendance', 'rollingattendance'],
  cgpa: ['cgpa'],
  last_sem_sgpa: ['lastsemsgpa', 'sgpa', 'lastsemestersgpa'],
  backlogs: ['backlogs', 'backlog', 'utbacklogs', 'backlogsinut'],
  last_cheating_date: ['lastcheatingdate', 'cheatingdate', 'cheating'],
  last_disciplinary_date: ['lastdisciplinarydate', 'disciplinarydate', 'disciplinary', 'cocviolationdate'],
  campus: ['campus', 'college', 'collegename', 'campusname'],
}

/** "hitech", "Hi Tech", "rgib", "ju" ... -> the campus name Web-Evaluator uses. */
export function toCampus(v: unknown): Campus | null | undefined {
  const n = norm(v)
  if (!n) return null
  return CAMPUSES.find(c => norm(c) === n)
}
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

export interface ParseResult { rows: StudentRecord[]; errors: string[]; unmatchedHeaders: string[] }

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null
  const n = Number(String(v).replace('%', '').trim())
  return Number.isFinite(n) ? n : null
}
function toDate(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/)          // DD/MM/YYYY
  if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const d = new Date(s)
  return isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10)
}

export function rowsToRecords(table: unknown[][]): ParseResult {
  const errors: string[] = []
  if (table.length < 2) return { rows: [], errors: ['The sheet has no data rows.'], unmatchedHeaders: [] }
  const header = table[0].map(norm)
  const idx = {} as Record<Col, number>
  for (const col of TEMPLATE_COLUMNS) idx[col] = header.findIndex(h => ALIASES[col].includes(h))
  const unmatchedHeaders = table[0].filter((_, i) => !Object.values(idx).includes(i)).map(String)
  if (idx.email < 0) return { rows: [], errors: ['No "email" column found.'], unmatchedHeaders }

  const seen = new Set<string>()
  const rows: StudentRecord[] = []
  table.slice(1).forEach((r, i) => {
    const line = i + 2
    const get = (c: Col) => (idx[c] >= 0 ? r[idx[c]] : null)
    const email = String(get('email') ?? '').trim().toLowerCase()
    if (!email) return
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errors.push(`Row ${line}: "${email}" is not an email.`); return }
    const campus = toCampus(get('campus'))
    if (campus === undefined) { errors.push(`Row ${line}: unknown college "${get('campus')}" (use ${CAMPUSES.join(', ')}).`); return }
    if (seen.has(email)) { errors.push(`Row ${line}: duplicate ${email}, later row kept.`) }
    seen.add(email)
    rows.push({
      email,
      name: get('name') ? String(get('name')).trim() : null,
      uid: get('uid') ? String(get('uid')).trim() : null,
      year: toNum(get('year')),
      attendance_pct: toNum(get('attendance_pct')),
      cgpa: toNum(get('cgpa')),
      last_sem_sgpa: toNum(get('last_sem_sgpa')),
      backlogs: toNum(get('backlogs')) ?? 0,
      last_cheating_date: toDate(get('last_cheating_date')),
      last_disciplinary_date: toDate(get('last_disciplinary_date')),
      campus,
    })
  })
  // keep the last row per email
  const byEmail = new Map(rows.map(r => [r.email, r]))
  return { rows: [...byEmail.values()], errors, unmatchedHeaders }
}

function parseCsv(text: string): string[][] {
  const out: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') q = false
      else cell += ch
    } else if (ch === '"') q = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cell); out.push(row); row = []; cell = ''
    } else cell += ch
  }
  if (cell || row.length) { row.push(cell); out.push(row) }
  return out.filter(r => r.some(c => c.trim()))
}

export async function parseStudentFile(file: File): Promise<ParseResult> {
  if (/\.csv$/i.test(file.name)) return rowsToRecords(parseCsv(await file.text()))
  const table = await readXlsxFile(file)
  return rowsToRecords(table as unknown[][])
}

/** A CSV template admins can fill in Excel and upload back. */
export function templateCsv(): string {
  return TEMPLATE_COLUMNS.join(',') + '\n' +
    'student@example.edu,Student Name,UID001,2,82,8.3,8.6,0,,,RGIB\n'
}
