import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { supabaseConfigured } from './lib/supabase'
import Shell from './components/Shell'
import Login from './pages/Login'
import StudentHome from './pages/student/StudentHome'
import Apply from './pages/student/Apply'
import Exceptions from './pages/student/Exceptions'
import Profile from './pages/student/Profile'
import Drives from './pages/student/Drives'
import Readiness from './pages/student/Readiness'
import Assessments from './pages/student/Assessments'
import AdminStudents from './pages/admin/Students'
import AdminExceptions from './pages/admin/Exceptions'
import AdminCycles from './pages/admin/Cycles'
import AdminCycle from './pages/admin/Cycle'
import Dashboard from './pages/admin/Dashboard'
import DriveList from './pages/admin/drives/DriveList'
import DriveForm from './pages/admin/drives/DriveForm'
import DriveView from './pages/admin/drives/DriveView'
import Applicants from './pages/admin/drives/Applicants'
import HrLeads from './pages/admin/hr/HrLeads'
import HrLeadForm from './pages/admin/hr/HrLeadForm'
import HrLeadImport from './pages/admin/hr/HrLeadImport'
import Tasks from './pages/admin/tasks/Tasks'
import Placed from './pages/admin/reports/Placed'
import Reports from './pages/admin/reports/Reports'
import Admins from './pages/admin/Admins'
import Overview from './pages/admin/Overview'
import Analytics from './pages/admin/Analytics'
import Approvals from './pages/admin/Approvals'
import AdminReadiness from './pages/admin/Readiness'
import AdminAssessments from './pages/admin/Assessments'
import Audit from './pages/admin/Audit'

function Protected({ children, admin, superOnly }: { children: JSX.Element; admin?: boolean; superOnly?: boolean }) {
  const { session, staff, isStaff, loading } = useAuth()
  if (loading) return <div className="p-8 text-vs-mute">Loading…</div>
  if (!session) return <Navigate to="/login" replace />
  if (admin && !isStaff) return <Navigate to="/" replace />
  if (superOnly && !staff.super) return <Navigate to="/admin" replace />
  return children
}

function SetupScreen() {
  return (
    <div className="min-h-screen grid place-items-center p-6">
      <div className="card max-w-xl space-y-3">
        <h1 className="text-lg font-semibold">Setup needed</h1>
        <p className="text-sm text-vs-mute">Copy <code>.env.example</code> to <code>.env</code> and fill in the same Supabase URL and anon key that Web-Evaluator uses. Then restart <code>npm run dev</code>.</p>
      </div>
    </div>
  )
}

export default function App() {
  if (!supabaseConfigured) return <SetupScreen />
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route element={<Protected><Shell /></Protected>}>
          <Route path="/" element={<StudentHome />} />
          <Route path="/apply/:cycleId" element={<Apply />} />
          <Route path="/profile" element={<Profile />} />
          <Route path="/drives" element={<Drives />} />
          <Route path="/positions" element={<Navigate to="/drives" replace />} />
          <Route path="/readiness" element={<Readiness />} />
          <Route path="/assessments" element={<Assessments />} />
          <Route path="/exceptions" element={<Exceptions />} />
        </Route>
        <Route path="/admin" element={<Protected admin><Shell admin /></Protected>}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="hr-leads" element={<HrLeads />} />
          <Route path="hr-leads/new" element={<HrLeadForm />} />
          <Route path="hr-leads/import" element={<HrLeadImport />} />
          <Route path="hr-leads/:id" element={<HrLeadForm />} />
          <Route path="tasks" element={<Tasks />} />
          <Route path="applicants" element={<Applicants />} />
          <Route path="placed" element={<Placed />} />
          <Route path="reports" element={<Reports />} />
          <Route path="overview" element={<Overview />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="students" element={<AdminStudents />} />
          <Route path="approvals" element={<Approvals />} />
          <Route path="exceptions" element={<AdminExceptions />} />
          <Route path="cycles" element={<AdminCycles />} />
          <Route path="cycles/:id" element={<AdminCycle />} />
          <Route path="drives" element={<DriveList />} />
          <Route path="drives/new" element={<DriveForm />} />
          <Route path="drives/:id" element={<DriveView />} />
          <Route path="drives/:id/edit" element={<DriveForm />} />
          <Route path="positions" element={<Navigate to="/admin/drives" replace />} />
          <Route path="readiness" element={<AdminReadiness />} />
          <Route path="assessments" element={<AdminAssessments />} />
          <Route path="audit" element={<Audit />} />
          <Route path="admins" element={<Protected superOnly><Admins /></Protected>} />
          <Route path="college-admins" element={<Navigate to="/admin/admins" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
