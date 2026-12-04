// Helpers for the change log (ip_audit_log). See "Change log" in supabase/schema.sql.

export interface AuditRow {
  id: number
  at: string
  actor_email: string | null
  table_name: string
  row_id: string | null
  ref_id: string | null
  action: 'insert' | 'update' | 'delete'
  changes: Record<string, unknown>
}

export const AREA_LABELS: Record<string, string> = {
  ip_companies: 'Company',
  ip_company_contacts: 'Contact',
  ip_company_activities: 'Call / email log',
  ip_positions: 'Position',
  ip_position_applications: 'Applicant',
  ip_student_records: 'Student record',
  ip_exceptions: 'Exception',
  ip_cycles: 'Cycle',
  ip_applications: 'Cycle application',
  ip_campus_admins: 'College admin',
  ip_coordinators: 'Coordinator',
  ip_readiness: 'Readiness tracker',
}

const ACTION_WORD = { insert: 'added', update: 'changed', delete: 'deleted' } as const

/** Best human name for the row: company name, contact name, role, email… */
export function rowName(r: AuditRow): string {
  const c = r.changes as Record<string, unknown>
  const pick = (k: string) => (typeof c[k] === 'string' ? (c[k] as string) : Array.isArray(c[k]) ? String((c[k] as unknown[])[1] ?? '') : '')
  return pick('name') || pick('role') || pick('email') || pick('note').slice(0, 40) || (r.row_id ?? '').slice(0, 8)
}

const show = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v))

/** One line per change, e.g. "stage: no_response → hiring". */
export function describe(r: AuditRow): string[] {
  if (r.action !== 'update') return [`${AREA_LABELS[r.table_name] ?? r.table_name} ${ACTION_WORD[r.action]}`]
  return Object.entries(r.changes).map(([k, v]) => {
    const [a, b] = Array.isArray(v) ? v : [undefined, v]
    return `${k.replace(/_/g, ' ')}: ${show(a)} → ${show(b)}`
  })
}

export function auditCsv(rows: AuditRow[]): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`
  const lines = [['When', 'Who', 'Area', 'Action', 'Item', 'Details']]
  for (const r of rows) lines.push([r.at, r.actor_email ?? 'system', AREA_LABELS[r.table_name] ?? r.table_name, r.action, rowName(r), describe(r).join('; ')])
  return lines.map(l => l.map(esc).join(',')).join('\n')
}

/** Friendlier text for database rule violations shown in forms. */
export function friendlyDbError(msg: string): string {
  if (msg.includes('ip_company_contacts_email_uniq')) return 'This contact is already listed for this company (same email).'
  if (msg.includes('ip_companies_name_uniq')) return 'A company with this name already exists.'
  if (/check constraint "ip_company_contacts_email/.test(msg) || /owner_email_check/.test(msg)) return 'That email address doesn\'t look valid.'
  if (/check constraint "ip_company_contacts_phone/.test(msg)) return 'Phone can only contain digits, spaces, +, - and brackets (7–20 characters).'
  if (/name_check/.test(msg)) return 'Name can\'t be empty.'
  return msg
}
