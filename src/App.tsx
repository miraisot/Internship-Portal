import { Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { supabaseConfigured } from './lib/supabase'
import Shell from './components/Shell'
import Login from './pages/Login'
import StudentHome from './pages/student/StudentHome'
import Apply from './pages/student/Apply'
import Positions from './pages/student/Positions'
import Exceptions from './pages/student/Exceptions'
import AdminStudents from './pages/admin/Students'
import AdminExceptions from './pages/admin/Exceptions'
import AdminCycles from './pages/admin/Cycles'
import AdminCycle from './pages/admin/Cycle'
import AdminPositions from './pages/admin/Positions'
import Team from './pages/admin/Team'
import Dashboard from './pages/admin/Dashboard'
import History from './pages/admin/History'
import AdminCompanies from './pages/admin/Companies'
import AdminCompany from './pages/admin/Company'
import AdminReadiness from './pages/admin/Readiness'

function Protected({ children, admin, superOnly, select, log }: { children: JSX.Element; admin?: boolean; superOnly?: boolean; select?: boolean; log?: boolean }) {
  const { session, staff, isStaff, canSelect, loading } = useAuth()
  if (loading) return <div className="p-8 text-vs-mute">Loading…</div>
  if (!session) return <Navigate to="/login" replace />
  if (admin && !isStaff) return <Navigate to="/" replace />
  if (superOnly && !staff.super) return <Navigate to="/admin" replace />
  if (select && !canSelect) return <Navigate to="/admin" replace />
  if (log && !(staff.super || staff.coordinator)) return <Navigate to="/admin" replace />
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
          <Route path="/positions" element={<Positions />} />
          <Route path="/exceptions" element={<Exceptions />} />
        </Route>
        <Route path="/admin" element={<Protected admin><Shell admin /></Protected>}>
          <Route index element={<Navigate to="dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="students" element={<Protected select><AdminStudents /></Protected>} />
          <Route path="exceptions" element={<Protected select><AdminExceptions /></Protected>} />
          <Route path="cycles" element={<Protected select><AdminCycles /></Protected>} />
          <Route path="cycles/:id" element={<Protected select><AdminCycle /></Protected>} />
          <Route path="positions" element={<AdminPositions />} />
          <Route path="companies" element={<AdminCompanies />} />
          <Route path="companies/:id" element={<AdminCompany />} />
          <Route path="readiness" element={<AdminReadiness />} />
          <Route path="team" element={<Protected superOnly><Team /></Protected>} />
          <Route path="history" element={<Protected log><History /></Protected>} />
          <Route path="college-admins" element={<Navigate to="/admin/team" replace />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AuthProvider>
  )
}
