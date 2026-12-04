import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const link = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-1.5 rounded text-sm ${isActive ? 'bg-vs-panel text-white' : 'text-vs-mute hover:text-vs-text'}`
const side = ({ isActive }: { isActive: boolean }) =>
  `flex items-center gap-2 px-3 py-2 rounded text-sm whitespace-nowrap ${isActive ? 'bg-vs-panel text-white' : 'text-vs-mute hover:text-vs-text hover:bg-vs-panel/50'}`

function AdminNav() {
  const { staff, canSelect } = useAuth()
  const group = 'px-3 pt-4 pb-1 text-[11px] uppercase tracking-wider text-vs-mute/70 hidden lg:block'
  return (
    <nav className="flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
      <div className={group}>Placements</div>
      <NavLink to="/admin/dashboard" className={side}>Dashboard</NavLink>
      <NavLink to="/admin/companies" className={side}>Companies & calls</NavLink>
      <NavLink to="/admin/positions" className={side}>Positions</NavLink>
      <div className={group}>Students</div>
      <NavLink to="/admin/readiness" className={side}>Readiness tracker</NavLink>
      {canSelect && (<>
        <div className={group}>Selection</div>
        <NavLink to="/admin/cycles" className={side}>Cycles</NavLink>
        <NavLink to="/admin/students" className={side}>Students</NavLink>
        <NavLink to="/admin/exceptions" className={side}>Exceptions</NavLink>
      </>)}
      {(staff.super || staff.coordinator) && (<>
        <div className={group}>Records</div>
        <NavLink to="/admin/history" className={side}>Change log</NavLink>
        {staff.super && <NavLink to="/admin/team" className={side}>Team</NavLink>}
      </>)}
    </nav>
  )
}

export default function Shell({ admin }: { admin?: boolean }) {
  const { profile, staff, isStaff, signOut } = useAuth()
  const badge = admin
    ? (staff.super ? 'All colleges' : staff.admin_campus ?? (staff.coordinator ? 'Placement coordinator' : null))
    : staff.campus
  return (
    <div className="min-h-screen flex flex-col">
      <header className="brand-header px-4 py-2 flex flex-wrap items-center gap-2">
        <img src="/mirai-logo.svg" alt="Mirai" className="h-6 mr-2" />
        <span className="font-semibold">Internships</span>
        {badge && <span className="pill-info mr-3">{badge}</span>}
        {!admin && (
          <nav className="flex flex-wrap gap-1">
            <NavLink to="/" end className={link}>My status</NavLink>
            <NavLink to="/positions" className={link}>Open positions</NavLink>
            <NavLink to="/exceptions" className={link}>Exceptions</NavLink>
          </nav>)}
        <div className="ml-auto flex items-center gap-2 text-sm">
          {isStaff && (
            <NavLink to={admin ? '/' : '/admin'} className="btn-ghost">{admin ? 'Student view' : 'Admin'}</NavLink>
          )}
          <span className="text-vs-mute hidden sm:inline">{profile?.email}</span>
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div>
      </header>
      {admin ? (
        <div className="flex-1 flex flex-col lg:flex-row">
          <aside className="lg:w-56 shrink-0 bg-vs-sidebar border-b lg:border-b-0 lg:border-r border-vs-border p-2 lg:p-3">
            <AdminNav />
          </aside>
          <main className="flex-1 min-w-0 w-full max-w-6xl mx-auto p-4 sm:p-6"><Outlet /></main>
        </div>
      ) : (
        <main className="flex-1 w-full max-w-6xl mx-auto p-4 sm:p-6"><Outlet /></main>
      )}
    </div>
  )
}
