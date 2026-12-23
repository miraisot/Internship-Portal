import { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Icon, type IconName } from './icons'

export function PageHeader({ title, sub, icon, back, children }: { title: string; sub?: ReactNode; icon?: IconName; back?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3 mb-5">
      {back && <Link to={back} className="btn-ghost !px-2.5" aria-label="Back"><Icon name="back" /></Link>}
      {icon && <span className="grid place-items-center w-10 h-10 rounded-xl bg-vs-accent/10 text-vs-accent"><Icon name={icon} className="w-5 h-5" /></span>}
      <div className="min-w-0">
        <h1 className="text-xl font-semibold leading-tight">{title}</h1>
        {sub && <p className="text-sm text-vs-mute mt-0.5">{sub}</p>}
      </div>
      {children && <div className="ml-auto flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  )
}

export function SchemaNotice() {
  return (
    <div className="card !py-3 mb-4 flex gap-3 items-start !border-amber-300 bg-amber-50 text-amber-900 text-sm">
      <Icon name="alert" className="w-5 h-5 shrink-0 mt-0.5" />
      <p>HR call details and drive notes need the latest database update. Ask the person who manages the database to run
        <code className="mx-1 px-1 rounded bg-amber-100">npm run db:apply</code>
        (it backs up all data first and only adds new tables and columns). Everything else works meanwhile.</p>
    </div>
  )
}

export function StatCard({ label, value, sub, icon, tone = 'accent', to }: { label: string; value: ReactNode; sub?: ReactNode; icon: IconName; tone?: 'accent' | 'bad' | 'ok'; /** Makes the whole card a link */ to?: string }) {
  const ring = tone === 'bad' ? 'bg-rose-50 text-rose-600' : tone === 'ok' ? 'bg-emerald-50 text-emerald-600' : 'bg-vs-accent/10 text-vs-accent'
  const body = (
    <>
      <span className={`grid place-items-center w-11 h-11 rounded-xl shrink-0 ${ring}`}><Icon name={icon} className="w-5 h-5" /></span>
      <div className="min-w-0">
        <div className="text-[13px] text-vs-mute">{label}</div>
        <div className="text-2xl font-semibold leading-tight mt-0.5">{value}</div>
        {sub && <div className="text-xs text-vs-mute mt-1">{sub}</div>}
      </div>
    </>
  )
  return to
    ? <Link to={to} className="card card-link flex items-start gap-4">{body}</Link>
    : <div className="card flex items-start gap-4">{body}</div>
}

/** A small number that opens the matching list. */
export function CountTile({ label, value, sub, to }: { label: string; value: ReactNode; sub?: ReactNode; to: string }) {
  return (
    <Link to={to} className="tile-link">
      <span className="block text-xs text-vs-mute">{label}</span>
      <span className="flex items-baseline gap-2"><span className="text-xl font-semibold leading-snug">{value}</span>
        {sub != null && <span className="text-xs text-vs-mute">{sub}</span>}</span>
    </Link>
  )
}

/** A labelled form field; `required` adds the red asterisk. */
export function Field({ label, required, className = '', children, hint }: { label: string; required?: boolean; className?: string; children: ReactNode; hint?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className={`label ${required ? 'req' : ''}`}>{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-vs-mute mt-1">{hint}</span>}
    </label>
  )
}
