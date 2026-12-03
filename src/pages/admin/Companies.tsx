import { FormEvent, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { fmtDate } from '../../lib/useStudentData'
import { useAuth } from '../../lib/auth'
import ChoiceField from '../../components/ChoiceField'
import { friendlyDbError } from '../../lib/audit'
import type { Company, CompanyContact, Position } from '../../lib/types'
import {
  COMPANY_STAGES, COMPANY_STAGE_LABELS, COMPANY_STAGE_PILL, INDUSTRIES, LOCATIONS, followUpState, isOpenStage, withExisting,
  type CompanyStage, type FollowUpState,
} from '../../lib/crm'

const FOLLOW_PILL: Record<FollowUpState, string> = { overdue: 'pill-bad', today: 'pill-warn', soon: 'pill-info', later: 'pill-mute' }
const blank = { name: '', website: '', industry: '', location: '' }

export default function AdminCompanies() {
  const { profile } = useAuth()
  const nav = useNavigate()
  const [companies, setCompanies] = useState<Company[]>([])
  const [contacts, setContacts] = useState<Pick<CompanyContact, 'company_id' | 'warmth'>[]>([])
  const [positions, setPositions] = useState<Pick<Position, 'company_id' | 'status'>[]>([])
  const [stage, setStage] = useState<CompanyStage | ''>('')
  const [mine, setMine] = useState(false)
  const [q, setQ] = useState('')
  const [form, setForm] = useState(blank)
  const [err, setErr] = useState<string | null>(null)
  const today = new Date()

  async function load() {
    const [c, k, p] = await Promise.all([
      supabase.from('ip_companies').select('*').order('name'),
      supabase.from('ip_company_contacts').select('company_id, warmth'),
      supabase.from('ip_positions').select('company_id, status').not('company_id', 'is', null),
    ])
    if (c.error) setErr(c.error.message)
    setCompanies((c.data as Company[]) ?? [])
    setContacts((k.data as typeof contacts) ?? [])
    setPositions((p.data as typeof positions) ?? [])
  }
  useEffect(() => { load() }, [])

  async function create(e: FormEvent) {
    e.preventDefault(); setErr(null)
    const { data, error } = await supabase.from('ip_companies')
      .insert({ ...form, name: form.name.trim(), owner_email: profile?.email ?? '' }).select('id').single()
    if (error) return setErr(error.code === '23505' ? `${form.name} is already in the list.` : friendlyDbError(error.message))
    nav(`/admin/companies/${data.id}`)
  }

  const counts = useMemo(() => {
    const m = new Map<CompanyStage, number>()
    companies.forEach(c => m.set(c.stage, (m.get(c.stage) ?? 0) + 1))
    return m
  }, [companies])

  const due = companies
    .filter(c => isOpenStage(c.stage) && ['overdue', 'today'].includes(followUpState(c.next_follow_up, today) ?? ''))
    .sort((a, b) => (a.next_follow_up ?? '').localeCompare(b.next_follow_up ?? ''))

  const shown = companies.filter(c =>
    (!stage || c.stage === stage) &&
    (!mine || c.owner_email === profile?.email) &&
    (!q || `${c.name} ${c.industry} ${c.location}`.toLowerCase().includes(q.toLowerCase())))

  const set = (k: keyof typeof blank) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value })
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <h1 className="text-lg font-semibold">Company outreach</h1>
          <p className="text-sm text-vs-mute">Every company we talk to, its contacts, and when to call next.</p>
        </div>
      </div>

      <section className="card space-y-2">
        <h2 className="font-semibold">Follow-ups due ({due.length})</h2>
        {due.length === 0 ? <p className="text-sm text-vs-mute">Nothing due today.</p> : (
          <table className="table"><thead><tr><th>Company</th><th>Stage</th><th>Due</th><th>Owner</th></tr></thead>
            <tbody>{due.map(c => {
              const st = followUpState(c.next_follow_up, today)!
              return (
                <tr key={c.id}>
                  <td><Link className="underline" to={`/admin/companies/${c.id}`}>{c.name}</Link></td>
                  <td><span className={COMPANY_STAGE_PILL[c.stage]}>{COMPANY_STAGE_LABELS[c.stage]}</span></td>
                  <td><span className={FOLLOW_PILL[st]}>{st === 'today' ? 'Today' : `Overdue · ${fmtDate(c.next_follow_up)}`}</span></td>
                  <td className="text-vs-mute">{c.owner_email || '—'}</td>
                </tr>)
            })}</tbody></table>)}
      </section>

      <form onSubmit={create} className="card grid sm:grid-cols-5 gap-3 items-end">
        <div className="sm:col-span-5 font-semibold">Add a company</div>
        <div><label className="label">Name</label><input className="input" value={form.name} onChange={set('name')} required /></div>
        <div><label className="label">Website</label><input className="input" value={form.website} onChange={set('website')} /></div>
        <div><label className="label">Industry</label>
          <ChoiceField value={form.industry} options={withExisting(INDUSTRIES, companies.map(c => c.industry))}
            onChange={industry => setForm({ ...form, industry })} /></div>
        <div><label className="label">Location</label>
          <ChoiceField value={form.location} options={withExisting(LOCATIONS, companies.map(c => c.location))}
            onChange={location => setForm({ ...form, location })} /></div>
        <div><button className="btn">Add</button></div>
        {err && <p className="text-sm text-rose-300 sm:col-span-5">{err}</p>}
      </form>

      <div className="flex flex-wrap gap-1.5">
        <button className={stage === '' ? 'btn-sm' : 'btn-ghost'} onClick={() => setStage('')}>All {companies.length}</button>
        {COMPANY_STAGES.map(s => (
          <button key={s} className={stage === s ? 'btn-sm' : 'btn-ghost'} onClick={() => setStage(s)}>
            {COMPANY_STAGE_LABELS[s]} {counts.get(s) ?? 0}
          </button>))}
      </div>
      <div className="flex flex-wrap gap-3 items-center">
        <input className="input max-w-xs" placeholder="Search name, industry, city" value={q} onChange={e => setQ(e.target.value)} />
        <label className="text-sm flex items-center gap-1.5"><input type="checkbox" checked={mine} onChange={e => setMine(e.target.checked)} />Only mine</label>
      </div>

      <div className="card overflow-x-auto">
        {shown.length === 0 ? <p className="text-sm text-vs-mute">No companies here yet.</p> : (
          <table className="table">
            <thead><tr><th>Company</th><th>Stage</th><th>Contacts</th><th>Open JDs</th><th>Next follow-up</th><th>Owner</th></tr></thead>
            <tbody>{shown.map(c => {
              const ks = contacts.filter(k => k.company_id === c.id)
              const warm = ks.filter(k => k.warmth === 'warm').length
              const jds = positions.filter(p => p.company_id === c.id && p.status === 'open').length
              const st = isOpenStage(c.stage) ? followUpState(c.next_follow_up, today) : null
              return (
                <tr key={c.id}>
                  <td><Link className="underline" to={`/admin/companies/${c.id}`}>{c.name}</Link>
                    <div className="text-xs text-vs-mute">{[c.industry, c.location].filter(Boolean).join(' · ')}</div></td>
                  <td><span className={COMPANY_STAGE_PILL[c.stage]}>{COMPANY_STAGE_LABELS[c.stage]}</span></td>
                  <td>{ks.length}{ks.length > 0 && <span className="text-xs text-vs-mute"> ({warm} warm)</span>}</td>
                  <td>{jds || '—'}</td>
                  <td>{st ? <span className={FOLLOW_PILL[st]}>{fmtDate(c.next_follow_up)}</span> : '—'}</td>
                  <td className="text-vs-mute">{c.owner_email || '—'}</td>
                </tr>)
            })}</tbody>
          </table>)}
      </div>
    </div>
  )
}
