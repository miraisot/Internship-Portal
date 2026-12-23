import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase, fetchAll } from '../../../lib/supabase'
import { useAuth } from '../../../lib/auth'
import { buildTimeline, type TimelineItem } from '../../../lib/leadTimeline'
import { todayIso } from '../../../lib/placementData'
import { fmtDateTime } from '../../../lib/useStudentData'
import type { AuditEntry, HrLead, LeadLog, LeadStage, LogKind, Position } from '../../../lib/types'
import { Icon, type IconName } from '../../../components/icons'
import { LogForm } from './LogForm'

const KIND_ICON: Record<LogKind, IconName> = { call: 'phone', email: 'file', whatsapp: 'phone', linkedin: 'users', meeting: 'users', note: 'edit' }
const iconOf = (t: TimelineItem): IconName => (t.log ? KIND_ICON[t.log.kind] : t.type === 'drive' ? 'briefcase' : t.type === 'created' ? 'plus' : 'edit')
type Show = 'all' | 'log' | 'other'

/** Log form and history of one HR lead. */
export function LeadTimeline({ lead, logs, drives, editable, onSaved, reload }: {
  lead: HrLead; logs: LeadLog[]; drives: Position[]; editable: boolean; onSaved: (stage: LeadStage, next: string | null) => void; reload: () => Promise<void>
}) {
  const { staff, profile } = useAuth()
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [show, setShow] = useState<Show>('all')
  const [err, setErr] = useState<string | null>(null)

  const loadAudit = useCallback(async () => {
    try {
      setAudit(await fetchAll<AuditEntry>((a, b) => supabase.from('ip_audit_log').select('*').eq('entity', 'hr_leads').eq('entity_id', lead.id).order('id').range(a, b)))
    } catch (e) { setErr(`Could not load the change history: ${(e as Error).message}`) }
  }, [lead.id])
  useEffect(() => { loadAudit() }, [loadAudit])

  const items = useMemo(() => buildTimeline(lead, logs, audit, drives), [lead, logs, audit, drives])
  const rows = items.filter(t => show === 'all' || (show === 'log') === (t.type === 'log'))
  const refresh = () => Promise.all([reload(), loadAudit()])

  async function remove(l: LeadLog) {
    if (!confirm('Delete this log entry? This cannot be undone.')) return
    const { data, error } = await supabase.from('ip_lead_logs').delete().eq('id', l.id).select('id')
    setErr(error ? error.message : data?.length ? null : 'Not deleted: only the person who added it or a special admin can.')
    await refresh()
  }

  const n = (s: Show) => (s === 'all' ? items.length : items.filter(t => (s === 'log') === (t.type === 'log')).length)
  return (
    <div className={`grid gap-5 items-start ${editable ? 'lg:grid-cols-[minmax(0,26rem)_1fr]' : ''}`}>
      {editable && (
        <section className="card">
          <h2 className="font-semibold mb-4">Log communication</h2>
          <LogForm lead={lead} today={todayIso()} onSaved={(s, nx) => { onSaved(s, nx); refresh() }} />
        </section>
      )}
      <section className="card">
        <div className="flex flex-wrap items-center gap-2 mb-5">
          <h2 className="font-semibold mr-auto">Timeline</h2>
          {([['all', 'All'], ['log', 'Communication'], ['other', 'Changes']] as [Show, string][]).map(([k, t]) => (
            <button key={k} type="button" aria-pressed={show === k} onClick={() => setShow(k)}
              className={`px-2.5 py-1 rounded-lg text-xs border ${show === k ? 'bg-mirai-blue text-white border-mirai-blue' : 'border-vs-border hover:bg-vs-panel'}`}>{t} {n(k)}</button>
          ))}
        </div>
        {err && <p role="alert" className="text-sm text-rose-300 mb-3">{err}</p>}
        {rows.length === 0 ? <p className="text-sm text-vs-mute">{show === 'log' ? 'No communication logged yet.' : 'Nothing here yet.'}</p> : (
          <ol>
            {rows.map((t, i) => (
              <li key={t.id} className="relative flex gap-3 pb-5 last:pb-0">
                {i < rows.length - 1 && <span aria-hidden="true" className="absolute left-4 top-8 bottom-0 w-px bg-vs-border" />}
                <span className={`grid place-items-center w-8 h-8 rounded-full shrink-0 ${t.type === 'log' ? 'bg-vs-accent/10 text-vs-accent' : 'bg-vs-panel text-vs-mute'}`}><Icon name={iconOf(t)} className="w-4 h-4" /></span>
                <div className="min-w-0 flex-1 pt-1">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    {t.driveId ? <Link to={`/admin/drives/${t.driveId}`} className="text-sm font-medium text-vs-accent hover:underline">{t.title}</Link> : <span className="text-sm font-medium">{t.title}</span>}
                    <span className="text-xs text-vs-mute">{fmtDateTime(t.at)}{t.by ? ` · ${t.by}` : ''}</span>
                    {t.log && (staff.super || (editable && t.log.created_by === profile?.id)) &&
                      <button type="button" className="ml-auto text-xs text-vs-mute hover:text-rose-500" onClick={() => remove(t.log!)}>Delete</button>}
                  </div>
                  {t.note && <p className="text-sm mt-1 whitespace-pre-line break-words">{t.note}</p>}
                  {t.changes.length > 0 && <ul className="text-xs text-vs-mute mt-1 space-y-0.5">{t.changes.map(c => <li key={c} className="break-words">{c}</li>)}</ul>}
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  )
}
