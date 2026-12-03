import { NavLink, Outlet } from 'react-router-dom'
import { useAuth } from '../lib/auth'
import { StudentDataProvider, useStudentData } from '../lib/useStudentData'
import { ADMIN_ROLE_LABELS } from '../lib/types'
import SnapshotBar from './SnapshotBar'

const link = ({ isActive }: { isActive: boolean }) =>
  `px-3 py-1.5 rounded text-sm ${isActive ? 'bg-vs-panel text-white' : 'text-vs-mute hover:text-vs-text'}`

export default function Shell({ admin }: { admin?: boolean }) {
  return admin ? <Frame admin /> : <StudentDataProvider><Frame /></StudentDataProvider>
}

/** Student quick snapshot, always visible under the header (no separate page). */
function StudentSnapshot() {
  const { snapshot } = useStudentData()
  return <div className="px-4 pb-3 pt-1 max-w-6xl mx-auto w-full"><SnapshotBar s={snapshot} /></div>
}

function Frame({ admin }: { admin?: boolean }) {
  const { profile, staff, isStaff, signOut } = useAuth()
  const badge = admin
    ? `${staff.role ? ADMIN_ROLE_LABELS[staff.role] : ''}${staff.super ? ' · All colleges' : staff.admin_campus ? ` · ${staff.admin_campus}` : ''}`
    : staff.campus
  return (
    <div className="min-h-screen flex flex-col">
      <header className="brand-header">
        <div className="px-4 py-2 flex flex-wrap items-center gap-2">
          <img src="/mirai-logo.svg" alt="Mirai" className="h-6 mr-2" />
          <span className="font-semibold">Internships</span>
          {badge && <span className="pill-info mr-3">{badge}</span>}
          <nav className="flex flex-wrap gap-1">
            {admin ? (<>
              <NavLink to="/admin/overview" className={link}>Student snapshot</NavLink>
              <NavLink to="/admin/analytics" className={link}>Analytics</NavLink>
              <NavLink to="/admin/cycles" className={link}>Cycles</NavLink>
              <NavLink to="/admin/students" className={link}>Records</NavLink>
              <NavLink to="/admin/approvals" className={link}>Approvals</NavLink>
              <NavLink to="/admin/exceptions" className={link}>Exceptions</NavLink>
              <NavLink to="/admin/drives" className={link}>Hiring pipeline</NavLink>
              <NavLink to="/admin/readiness" className={link}>Readiness</NavLink>
              <NavLink to="/admin/assessments" className={link}>Assessments</NavLink>
              <NavLink to="/admin/audit" className={link}>Audit log</NavLink>
              {staff.super && <NavLink to="/admin/admins" className={link}>Admins</NavLink>}
            </>) : (<>
              <NavLink to="/" end className={link}>Eligibility</NavLink>
              <NavLink to="/profile" className={link}>Profile</NavLink>
              <NavLink to="/drives" className={link}>Hiring pipeline</NavLink>
              <NavLink to="/readiness" className={link}>Readiness</NavLink>
              <NavLink to="/assessments" className={link}>Assessments</NavLink>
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
        </div>
        {!admin && <StudentSnapshot />}
      </header>
      <main className="flex-1 w-full max-w-6xl mx-auto p-4 sm:p-6"><Outlet /></main>
    </div>
  )
}
