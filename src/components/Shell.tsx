import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { supabase, fetchAll } from '../lib/supabase'
import { todayIso } from '../lib/placementData'
import { dueOf } from '../lib/tasks'
import { StudentDataProvider, useStudentData } from '../lib/useStudentData'
import { AdminCampusProvider, useAdminCampus } from '../lib/adminCampus'
import { ADMIN_ROLE_LABELS, type Campus, type HrLead } from '../lib/types'
import { Icon, type IconName } from './icons'
import SnapshotBar from './SnapshotBar'

const link = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-1.5 rounded text-sm ${isActive ? 'bg-vs-panel text-white' : 'text-vs-mute hover:text-vs-text'}`

export default function Shell({ admin }: { admin?: boolean }) {
  return admin
    ? <AdminCampusProvider><AdminFrame /></AdminCampusProvider>
    : <StudentDataProvider><Frame /></StudentDataProvider>
}

/** Student quick snapshot, always visible under the header (no separate page). */
function StudentSnapshot() {
  const { snapshot } = useStudentData()
  return <div className="px-4 pb-3 pt-1 max-w-6xl mx-auto w-full"><SnapshotBar s={snapshot} /></div>
}

function Frame() {
  const { profile, staff, isStaff, signOut } = useAuth()
  return (
    <div className="min-h-screen flex flex-col">
      <header className="brand-header">
        <div className="px-4 py-2 flex flex-wrap items-center gap-2">
          <img src="/mirai-logo.svg" alt="Mirai" className="h-6 mr-2" />
          <span className="font-semibold">Internships</span>
          {staff.campus && <span className="pill-info mr-3">{staff.campus}</span>}
          <nav className="flex flex-wrap gap-1">
            <NavLink to="/" end className={link}>Eligibility</NavLink>
            <NavLink to="/profile" className={link}>Profile</NavLink>
            <NavLink to="/drives" className={link}>Hiring pipeline</NavLink>
            <NavLink to="/readiness" className={link}>Readiness</NavLink>
            <NavLink to="/assessments" className={link}>Assessments</NavLink>
            <NavLink to="/exceptions" className={link}>Exceptions</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-2 text-sm">
            {isStaff && <NavLink to="/admin" className="btn-ghost">Admin</NavLink>}
            <span className="text-vs-mute hidden sm:inline">{profile?.email}</span>
            <button className="btn-ghost" onClick={signOut}>Sign out</button>
          </div>
        </div>
        <StudentSnapshot />
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto p-4 sm:p-6"><Outlet /></main>
    </div>
  )
}

// ---------------------------------------------------------------- admin

interface NavItem { to: string; label: string; icon: IconName; superOnly?: boolean; badge?: 'overdue' }
const NAV: Array<{ title?: string; items: NavItem[] }> = [
  { items: [{ to: '/admin/dashboard', label: 'Dashboard', icon: 'dashboard' }] },
  { title: 'Placement', items: [
    { to: '/admin/hr-leads', label: 'HR Call Details', icon: 'phone' },
    { to: '/admin/drives', label: 'Drive Details', icon: 'briefcase' },
    { to: '/admin/placed', label: 'Placed candidates', icon: 'award' },
    { to: '/admin/analytics', label: 'Analytics', icon: 'chart' },
    { to: '/admin/reports', label: 'Reports', icon: 'file' },
  ] },
  { title: 'Tasks', items: [
    { to: '/admin/tasks', label: 'Tasks', icon: 'calendar' },
    { to: '/admin/tasks?view=overdue', label: 'Overdue tasks', icon: 'alert', badge: 'overdue' },
  ] },
  { title: 'Students', items: [
    { to: '/admin/students', label: 'Records', icon: 'table' },
    { to: '/admin/overview', label: 'Student snapshot', icon: 'users' },
    { to: '/admin/approvals', label: 'Approvals', icon: 'check' },
    { to: '/admin/exceptions', label: 'Exceptions', icon: 'alert' },
  ] },
  { title: 'Selection', items: [
    { to: '/admin/cycles', label: 'Cycles', icon: 'cycle' },
    { to: '/admin/readiness', label: 'Readiness', icon: 'book' },
    { to: '/admin/assessments', label: 'Assessments', icon: 'award' },
  ] },
  { title: 'System', items: [
    { to: '/admin/audit', label: 'Audit log', icon: 'file' },
    { to: '/admin/admins', label: 'Admins', icon: 'shield', superOnly: true },
  ] },
]

/** Open HR leads in the current college view whose follow-up date has passed. Re-read on every page change. */
function useOverdueCount() {
  const { staff } = useAuth()
  const { inView } = useAdminCampus()
  const { pathname, search } = useLocation()
  const [leads, setLeads] = useState<Pick<HrLead, 'campus' | 'lead_stage' | 'next_follow_up'>[]>([])
  useEffect(() => {
    let live = true
    fetchAll<Pick<HrLead, 'campus' | 'lead_stage' | 'next_follow_up'>>((a, b) =>
      supabase.from('ip_hr_leads').select('campus, lead_stage, next_follow_up').not('next_follow_up', 'is', null).range(a, b))
      .then(r => { if (live) setLeads(r) }, () => { if (live) setLeads([]) })   // table missing before db:apply
    return () => { live = false }
  }, [pathname, search, staff])
  const today = todayIso()
  return leads.filter(l => inView(l.campus) && dueOf(l, today) === 'overdue').length
}

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { staff } = useAuth()
  const { pathname, search } = useLocation()
  const overdue = useOverdueCount()
  // Tasks and Overdue tasks share a path; tell them apart by ?view=overdue.
  const onOverdue = pathname === '/admin/tasks' && new URLSearchParams(search).get('view') === 'overdue'
  const activeOf = (it: NavItem, isActive: boolean) =>
    it.to.startsWith('/admin/tasks') ? pathname === '/admin/tasks' && it.to.includes('view=overdue') === onOverdue : isActive
  const item = (it: NavItem) => ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-3 px-3 py-2 rounded-lg text-[14px] transition-colors ${activeOf(it, isActive)
      ? 'bg-vs-accent/10 text-vs-accent font-semibold'
      : 'text-vs-mute hover:bg-vs-panel hover:text-vs-text'}`
  return (
    <div className="flex flex-col h-full">
      <div className="h-16 shrink-0 flex items-center px-5 bg-mirai-navy">
        <img src="/mirai-logo.svg" alt="Mirai Placements" className="h-6" />
      </div>
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {NAV.map((g, i) => (
          <div key={i}>
            {g.title && <div className="px-3 mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-vs-mute/80">{g.title}</div>}
            <div className="space-y-0.5">
              {g.items.filter(it => !it.superOnly || staff.super).map(it => (
                <NavLink key={it.to} to={it.to} className={item(it)} onClick={onNavigate}>
                  <Icon name={it.icon} className="w-[18px] h-[18px] shrink-0" />{it.label}
                  {it.badge === 'overdue' && overdue > 0 && (
                    <span className="ml-auto min-w-[1.375rem] h-5 px-1.5 grid place-items-center rounded-full bg-rose-600 text-white text-[11px] font-semibold"
                      aria-label={`${overdue} overdue`}>{overdue > 99 ? '99+' : overdue}</span>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        ))}
      </nav>
    </div>
  )
}

/** College filter for the whole console. Fixed to their own college for approved / college admins. */
function CampusSwitch() {
  const { campus, setCampus, fixed, colleges, allLabel } = useAdminCampus()
  if (fixed) {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-mirai-blue to-mirai-teal px-4 py-2 text-sm font-medium text-white shadow-sm">
        <Icon name="building" />{fixed}
      </span>
    )
  }
  return (
    <label className="relative inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-mirai-blue to-mirai-teal pl-4 pr-9 py-2 text-sm font-medium text-white shadow-sm cursor-pointer">
      <Icon name="filter" />
      <span className="sr-only">College</span>
      <select value={campus} onChange={e => setCampus(e.target.value as Campus | '')}
        className="appearance-none bg-transparent font-medium focus:outline-none cursor-pointer [&>option]:text-slate-800">
        <option value="">{allLabel}</option>
        {colleges.map(c => <option key={c} value={c}>{c}</option>)}
      </select>
      <Icon name="chevron" className="w-4 h-4 absolute right-3 pointer-events-none" />
    </label>
  )
}

function ProfileMenu() {
  const { profile, staff, signOut } = useAuth()
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])
  const name = profile?.full_name || profile?.email || ''
  const initials = name.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map(s => s[0]!.toUpperCase()).join('')
  const role = staff.role ? ADMIN_ROLE_LABELS[staff.role] : 'Admin'
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-3 rounded-full pl-1 pr-2 py-1 hover:bg-vs-panel" aria-haspopup="menu" aria-expanded={open}>
        <span className="relative grid place-items-center w-10 h-10 rounded-full bg-gradient-to-br from-mirai-blue to-mirai-teal text-white text-sm font-semibold">
          {initials || '?'}
          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white" />
        </span>
        <span className="hidden md:block text-left leading-tight">
          <span className="block text-sm font-medium text-vs-text max-w-[14rem] truncate">{profile?.full_name || profile?.email}</span>
          <span className="block text-xs text-vs-mute">{role}</span>
        </span>
        <Icon name="chevron" className="hidden md:block w-4 h-4 text-vs-mute" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 mt-2 w-64 rounded-xl border border-vs-border bg-vs-card shadow-lg p-2 z-30">
          <div className="px-3 py-2 border-b border-vs-border mb-1">
            <div className="text-sm font-medium truncate">{profile?.email}</div>
            <div className="text-xs text-vs-mute">{role}{staff.super ? ' · All colleges' : staff.admin_campuses.length ? ` · ${staff.admin_campuses.join(', ')}` : ''}</div>
          </div>
          <NavLink to="/" className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-vs-panel" role="menuitem"><Icon name="eye" />Student view</NavLink>
          <button onClick={signOut} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm hover:bg-vs-panel text-rose-600" role="menuitem"><Icon name="logout" />Sign out</button>
        </div>
      )}
    </div>
  )
}

function AdminFrame() {
  const [menu, setMenu] = useState(false)
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return (
    <div className="theme-light min-h-screen bg-vs-bg text-vs-text">
      {/* Sidebar: fixed on large screens, a drawer on small ones */}
      <aside className={`fixed inset-y-0 left-0 z-40 w-64 bg-vs-sidebar border-r border-vs-border transition-transform lg:translate-x-0 ${menu ? 'translate-x-0 shadow-xl' : '-translate-x-full'}`}>
        <Sidebar onNavigate={() => setMenu(false)} />
      </aside>
      {menu && <div className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden" onClick={() => setMenu(false)} />}

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 px-4 sm:px-6 pt-4">
          <div className="h-16 flex items-center gap-3 rounded-2xl bg-white border border-vs-border/70 shadow-[0_1px_3px_rgba(16,24,64,0.06)] px-4">
            <button className="lg:hidden p-2 rounded-lg hover:bg-vs-panel" onClick={() => setMenu(true)} aria-label="Open menu"><Icon name="menu" className="w-5 h-5" /></button>
            <CampusSwitch />
            <div className="ml-auto"><ProfileMenu /></div>
          </div>
        </header>
        <main className="px-4 sm:px-6 py-6 max-w-[1400px]"><Outlet /></main>
      </div>
    </div>
  )
}
