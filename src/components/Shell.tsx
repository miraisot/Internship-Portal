import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const link = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-1.5 rounded text-sm ${isActive ? 'bg-vs-panel text-white' : 'text-vs-mute hover:text-vs-text'}`

export default function Shell({ admin }: { admin?: boolean }) {
  const { profile, staff, isStaff, signOut } = useAuth()
  const badge = admin ? (staff.super ? 'All colleges' : staff.admin_campus) : staff.campus
  return (
    <div className="min-h-screen flex flex-col">
      <header className="brand-header px-4 py-2 flex flex-wrap items-center gap-2">
        <img src="/mirai-logo.svg" alt="Mirai" className="h-6 mr-2" />
        <span className="font-semibold">Internships</span>
        {badge && <span className="pill-info mr-3">{badge}</span>}
        <nav className="flex flex-wrap gap-1">
          {admin ? (<>
            <NavLink to="/admin/cycles" className={link}>Cycles</NavLink>
            <NavLink to="/admin/students" className={link}>Students</NavLink>
            <NavLink to="/admin/exceptions" className={link}>Exceptions</NavLink>
            <NavLink to="/admin/companies" className={link}>Companies</NavLink>
            <NavLink to="/admin/positions" className={link}>Positions</NavLink>
            {staff.super && <NavLink to="/admin/college-admins" className={link}>College admins</NavLink>}
          </>) : (<>
            <NavLink to="/" end className={link}>My status</NavLink>
            <NavLink to="/positions" className={link}>Open positions</NavLink>
            <NavLink to="/exceptions" className={link}>Exceptions</NavLink>
          </>)}
        </nav>
        <div className="ml-auto flex items-center gap-2 text-sm">
          {isStaff && (
            <NavLink to={admin ? '/' : '/admin'} className="btn-ghost">{admin ? 'Student view' : 'Admin'}</NavLink>
          )}
          <span className="text-vs-mute hidden sm:inline">{profile?.email}</span>
          <button className="btn-ghost" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto p-4 sm:p-6"><Outlet /></main>
    </div>
  )
}
