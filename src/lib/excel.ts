// Parse the student sheet (.xlsx or .csv) into ip_student_records rows.
// Headers are matched loosely ("Attendance %", "attendance_pct", "Attendance"
// all work) so admins can export straight from their existing sheet.
import readXlsxFile from 'read-excel-file'
import { CAMPUSES, TERMS, isSchoolTerm, type Campus, type StudentRecord, type Term } from './types'

export const TEMPLATE_COLUMNS = [
  'email', 'name', 'uid', 'year', 'attendance_pct', 'cgpa', 'last_sem_sgpa',
  'backlogs', 'last_cheating_date', 'last_disciplinary_date', 'campus',
  'batch', 'branch', 'semester',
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
  batch: ['batch', 'batchyear', 'admissionbatch', 'session'],
  branch: ['branch', 'department', 'dept', 'program', 'course'],
  semester: ['semester', 'sem', 'currentsemester', 'currentsem'],
}

/** "hitech", "Hi Tech", "rgib", "ju" ... -> the campus name Web-Evaluator uses. */
export function toCampus(v: unknown): Campus | null | undefined {
  const n = norm(v)
  if (!n) return null
  return CAMPUSES.find(c => norm(c) === n)
}
const norm = (s: unknown) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

/** Only the cells that were filled in: a blank cell must never clear a saved value. */
export type StudentImportRow = Partial<StudentRecord> & { email: string }
export interface ParseResult { rows: StudentImportRow[]; errors: string[]; unmatchedHeaders: string[] }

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
  const rows: StudentImportRow[] = []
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
    const filled = (c: Col) => String(get(c) ?? '').trim() !== ''
    const row: StudentRecord = {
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
      batch: get('batch') ? String(get('batch')).trim() : null,
      branch: get('branch') ? String(get('branch')).trim() : null,
      semester: toNum(get('semester')),
    }
    rows.push(Object.fromEntries(Object.entries(row).filter(([k]) => k === 'email' || filled(k as Col))) as StudentImportRow)
  })
  // keep the last row per email
  const byEmail = new Map(rows.map(r => [r.email, r]))
  return { rows: [...byEmail.values()], errors, unmatchedHeaders }
}

function parseCsv(text: string, keepBlankRows = false): string[][] {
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
  return keepBlankRows ? out : out.filter(r => r.some(c => c.trim()))
}

/** First sheet as rows of cells. keepBlankRows: row numbers then match the ones in the sheet. */
export async function readTable(file: File, keepBlankRows = false): Promise<unknown[][]> {
  if (/\.csv$/i.test(file.name)) return parseCsv(await file.text(), keepBlankRows)
  return (await readXlsxFile(file)) as unknown[][]
}

export async function parseStudentFile(file: File): Promise<ParseResult> {
  return rowsToRecords(await readTable(file))
}

// ---------- Marks sheet (one row per student, one column per term) ----------
export const MARKS_COLUMNS = ['email', 'class10_pct', 'class12_pct', 'sem1', 'sem2', 'sem3', 'sem4', 'sem5', 'sem6', 'sem7', 'sem8'] as const
export interface MarksRow { email: string; term: Term; score: number }
export interface MarksParseResult { rows: MarksRow[]; students: number; errors: string[] }

const TERM_ALIASES: Record<Term, string[]> = {
  class10: ['class10pct', 'class10', '10th', '10thpct', 'tenth', 'ssc'],
  class12: ['class12pct', 'class12', '12th', '12thpct', 'twelfth', 'hsc'],
  sem1: ['sem1', 'sem1sgpa', 'semester1'], sem2: ['sem2', 'sem2sgpa', 'semester2'],
  sem3: ['sem3', 'sem3sgpa', 'semester3'], sem4: ['sem4', 'sem4sgpa', 'semester4'],
  sem5: ['sem5', 'sem5sgpa', 'semester5'], sem6: ['sem6', 'sem6sgpa', 'semester6'],
  sem7: ['sem7', 'sem7sgpa', 'semester7'], sem8: ['sem8', 'sem8sgpa', 'semester8'],
}

export function rowsToMarks(table: unknown[][]): MarksParseResult {
  if (table.length < 2) return { rows: [], students: 0, errors: ['The sheet has no data rows.'] }
  const header = table[0].map(norm)
  const emailIdx = header.findIndex(h => ALIASES.email.includes(h))
  if (emailIdx < 0) return { rows: [], students: 0, errors: ['No "email" column found.'] }
  const cols = TERMS.map(t => [t, header.findIndex(h => TERM_ALIASES[t].includes(h))] as const).filter(([, i]) => i >= 0)
  if (!cols.length) return { rows: [], students: 0, errors: ['No marks columns found (class10_pct, class12_pct, sem1 … sem8).'] }
  const errors: string[] = []
  const out = new Map<string, MarksRow>()
  const emails = new Set<string>()
  table.slice(1).forEach((r, i) => {
    const email = String(r[emailIdx] ?? '').trim().toLowerCase()
    if (!email) return
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { errors.push(`Row ${i + 2}: "${email}" is not an email.`); return }
    for (const [term, idx] of cols) {
      const v = toNum(r[idx])
      if (v == null) continue
      const max = isSchoolTerm(term) ? 100 : 10
      if (v < 0 || v > max) { errors.push(`Row ${i + 2}: ${term} = ${v} is out of range (0–${max}).`); continue }
      out.set(`${email}|${term}`, { email, term, score: v })
      emails.add(email)
    }
  })
  return { rows: [...out.values()], students: emails.size, errors }
}

export async function parseMarksFile(file: File): Promise<MarksParseResult> {
  return rowsToMarks(await readTable(file))
}

export function marksTemplateCsv(): string {
  return MARKS_COLUMNS.join(',') + '\n' + 'student@example.edu,88.4,91,8.6,8.9,,,,,,\n'
}

/** A CSV template admins can fill in Excel and upload back. */
export function templateCsv(): string {
  return TEMPLATE_COLUMNS.join(',') + '\n' +
    'student@example.edu,Student Name,UID001,2,82,8.3,8.6,0,,,RGIB,2023-27,CSE,3\n'
}
