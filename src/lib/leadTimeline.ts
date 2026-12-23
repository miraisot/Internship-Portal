// One HR lead's history: communication log, changes from the audit log and drives. Pure: no Supabase, no React.
import { LEAD_SOURCE_LABELS, LEAD_STAGE_LABELS, LOG_KIND_LABELS, LOG_OUTCOME_LABELS, WORK_MODE_LABELS, type AuditEntry, type HrLead, type LeadLog, type Position } from './types.ts'

export interface TimelineItem {
  id: string
  at: string
  type: 'log' | 'change' | 'drive' | 'created'
  title: string
  /** Who did it: a name or an email */
  by: string
  note: string
  /** e.g. "Stage: New → Contacted" */
  changes: string[]
  log?: LeadLog
  driveId?: string
}

const FIELDS: Record<string, string> = {
  lead_stage: 'Stage', next_follow_up: 'Next follow-up', coordinator: 'Coordinator', company: 'Company', technology: 'Technology',
  lead_source: 'Lead source', work_mode: 'Mode', lead_date: 'Lead date', address: 'Address', campuses: 'Colleges', other_college: 'Other college',
  hr_name: 'Main contact', hr_designation: 'Designation', hr_mobile: 'Mobile', hr_email: 'Email',
}
const LABELS: Record<string, Record<string, string>> = { lead_stage: LEAD_STAGE_LABELS, lead_source: LEAD_SOURCE_LABELS, work_mode: WORK_MODE_LABELS }

function show(field: string, v: unknown): string {
  if (Array.isArray(v)) return v.join(', ') || '—'
  if (v == null || v === '') return '—'
  return LABELS[field]?.[String(v)] ?? String(v)
}

/** Audit "update" -> readable lines. Long text (remark) and the contact list are only named. */
export function changeLines(changes: Record<string, unknown>): string[] {
  const out: string[] = []
  for (const [k, v] of Object.entries(changes)) {
    const c = v as { from?: unknown; to?: unknown }
    if (k === 'remark') out.push('Remark edited')
    else if (k === 'contacts') out.push('Other contacts edited')
    else if (FIELDS[k]) out.push(`${FIELDS[k]}: ${show(k, c?.from)} → ${show(k, c?.to)}`)
  }
  return out
}

export const logTitle = (l: Pick<LeadLog, 'kind' | 'outcome' | 'contact'>) =>
  [LOG_KIND_LABELS[l.kind] + (l.outcome ? ` · ${LOG_OUTCOME_LABELS[l.outcome]}` : ''), l.contact].filter(Boolean).join(' · ')

/** Newest first. A stage or follow-up change saved together with a log entry is shown inside that entry. */
export function buildTimeline(lead: HrLead, logs: LeadLog[], audit: AuditEntry[], drives: Position[]): TimelineItem[] {
  // Both rows are written in one transaction, so they carry the same time
  const logAt = new Map(logs.map(l => [Date.parse(l.created_at), l.id]))
  const inLog = new Map<string, string[]>()
  const items: TimelineItem[] = []
  let created = false
  for (const e of audit) {
    if (e.action === 'insert') {
      created = true
      const remark = (e.changes as { remark?: unknown }).remark
      items.push({ id: `a${e.id}`, at: e.at, type: 'created', title: 'Lead added', by: e.actor_email ?? '', note: typeof remark === 'string' ? remark : '', changes: [] })
    } else if (e.action === 'update') {
      const lines = changeLines(e.changes as Record<string, unknown>)
      if (!lines.length) continue
      const id = logAt.get(Date.parse(e.at))
      if (id) inLog.set(id, [...(inLog.get(id) ?? []), ...lines])
      else items.push({ id: `a${e.id}`, at: e.at, type: 'change', title: 'Details changed', by: e.actor_email ?? '', note: '', changes: lines })
    }
  }
  if (!created) items.push({ id: 'created', at: lead.created_at, type: 'created', title: 'Lead added', by: '', note: '', changes: [] })
  for (const l of logs) items.push({ id: l.id, at: l.happened_at, type: 'log', title: logTitle(l), by: l.by_name, note: l.note, changes: inLog.get(l.id) ?? [], log: l })
  for (const p of drives) items.push({ id: `d${p.id}`, at: p.created_at, type: 'drive', title: `Drive created: ${p.role}`, by: '', note: '', changes: [], driveId: p.id })
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
}

/** The latest communication of each lead. */
export function lastLogs(logs: LeadLog[]): Map<string, LeadLog> {
  const m = new Map<string, LeadLog>()
  for (const l of logs) {
    const cur = m.get(l.lead_id)
    if (!cur || Date.parse(l.happened_at) > Date.parse(cur.happened_at)) m.set(l.lead_id, l)
  }
  return m
}

/** Database error -> what to do, when the log table isn't there yet. */
export const logSaveError = (msg: string) =>
  /ip_log_lead|ip_lead_logs/.test(msg) && /find|exist/i.test(msg)
    ? 'The communication log needs the latest database update. Ask the person who manages the database to run "npm run db:apply", then try again. Nothing was saved.' : msg
