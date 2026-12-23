import { useState } from 'react'
import { supabase } from '../../../lib/supabase'
import { leadContacts } from '../../../lib/contacts'
import { leadSaveError } from '../../../lib/leadOverview'
import { logSaveError } from '../../../lib/leadTimeline'
import { addDays } from '../../../lib/tasks'
import { LEAD_STAGE_LABELS, LOG_KIND_LABELS, LOG_OUTCOME_LABELS, type HrLead, type LeadStage, type LogKind, type LogOutcome } from '../../../lib/types'

/** Now, as a datetime-local value in the browser's time zone. */
const localNow = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }
const QUICK: Array<[string, number]> = [['Tomorrow', 1], ['+3 days', 3], ['+1 week', 7], ['+2 weeks', 14]]

/** Records one call, email, message or meeting, with the lead's new stage and next follow-up. */
export function LogForm({ lead, today, autoFocus, onSaved }: { lead: HrLead; today: string; autoFocus?: boolean; onSaved: (stage: LeadStage, next: string | null) => void }) {
  const [kind, setKind] = useState<LogKind>('call')
  const [outcome, setOutcome] = useState<LogOutcome>('connected')
  const [contact, setContact] = useState(leadContacts(lead)[0]?.name ?? '')
  const [at, setAt] = useState(localNow)
  const [note, setNote] = useState('')
  const [stage, setStage] = useState<LeadStage>(lead.lead_stage === 'new' ? 'contacted' : lead.lead_stage)
  const [next, setNext] = useState(lead.next_follow_up && lead.next_follow_up > today ? lead.next_follow_up : addDays(today, 3))
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const closing = stage === 'closed' || stage === 'not_interested'
  const names = [...new Set(leadContacts(lead).map(c => c.name).filter(Boolean))]
  const id = (k: string) => `${k}-${lead.id}`

  async function save() {
    setErr(null)
    if (!at || new Date(at).getTime() > Date.now() + 60000) return setErr('The date and time can’t be in the future.')
    const nextDate = closing ? null : next || null
    setBusy(true)
    const { error } = await supabase.rpc('ip_log_lead', {
      p_lead: lead.id, p_kind: kind, p_outcome: kind === 'call' ? outcome : '', p_contact: contact, p_note: note.trim(), p_at: new Date(at).toISOString(),
      p_stage: stage === lead.lead_stage ? null : stage, p_set_next: nextDate !== lead.next_follow_up, p_next: nextDate,
    })
    setBusy(false)
    if (error) return setErr(logSaveError(leadSaveError(error.message)))
    setNote(''); setAt(localNow())
    onSaved(stage, nextDate)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Type">
        {(Object.keys(LOG_KIND_LABELS) as LogKind[]).map(k => (
          <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}
            className={`px-3 py-1.5 rounded-lg text-sm border ${kind === k ? 'bg-mirai-blue text-white border-mirai-blue' : 'border-vs-border hover:bg-vs-panel'}`}>{LOG_KIND_LABELS[k]}</button>
        ))}
      </div>
      <div className="grid sm:grid-cols-2 gap-3">
        {kind === 'call' && <div><label className="label" htmlFor={id('outcome')}>Call result</label>
          <select id={id('outcome')} className="input" value={outcome} onChange={e => setOutcome(e.target.value as LogOutcome)}>
            {Object.entries(LOG_OUTCOME_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>}
        <div><label className="label" htmlFor={id('contact')}>Contact person</label>
          <input id={id('contact')} className="input" list={id('names')} placeholder="Name" value={contact} onChange={e => setContact(e.target.value)} />
          <datalist id={id('names')}>{names.map(n => <option key={n} value={n} />)}</datalist></div>
        <div><label className="label" htmlFor={id('at')}>Date and time</label>
          <input id={id('at')} className="input" type="datetime-local" max={localNow()} value={at} onChange={e => setAt(e.target.value)} /></div>
      </div>
      <div><label className="label" htmlFor={id('note')}>What was discussed</label>
        <textarea id={id('note')} autoFocus={autoFocus} className="input min-h-[6rem]" value={note} onChange={e => setNote(e.target.value)}
          placeholder="e.g. Spoke to HR, they will share the JD by Friday" /></div>
      <div className="grid sm:grid-cols-2 gap-3">
        <div><label className="label" htmlFor={id('stage')}>Lead stage</label>
          <select id={id('stage')} className="input" value={stage} onChange={e => setStage(e.target.value as LeadStage)}>
            {Object.entries(LEAD_STAGE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        {!closing && <div><label className="label" htmlFor={id('next')}>Next follow-up</label>
          <input id={id('next')} type="date" className="input" min={today} value={next} onChange={e => setNext(e.target.value)} />
          <div className="flex flex-wrap gap-1 mt-1.5">
            {QUICK.map(([t, n]) => <button key={t} type="button" className="btn-sm" onClick={() => setNext(addDays(today, n))}>{t}</button>)}
            <button type="button" className="btn-sm" onClick={() => setNext('')}>No date</button>
          </div></div>}
      </div>
      {err && <p role="alert" className="text-sm text-rose-300">{err}</p>}
      <button type="button" className="btn" disabled={busy || (kind !== 'call' && !note.trim())} onClick={save}>{busy ? 'Saving…' : 'Save to log'}</button>
    </div>
  )
}
