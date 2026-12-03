import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'
import { buildSnapshot, type Snapshot } from './pipeline'
import type {
  Application, Cycle, ExceptionClaim, Marks, Position, PositionApplication, Round, RoundResult,
  StudentDocument, StudentProfile, StudentRecord,
} from './types'

/** Everything the student pages need, loaded once under the student's own RLS. */
interface StudentData {
  profile: ReturnType<typeof useAuth>['profile']
  record: StudentRecord | null
  applications: Application[]
  exceptions: ExceptionClaim[]
  cycles: Cycle[]
  personal: StudentProfile | null
  marks: Marks[]
  documents: StudentDocument[]
  positions: Position[]
  positionApps: PositionApplication[]
  rounds: Round[]
  results: RoundResult[]
  snapshot: Snapshot | null
  loading: boolean
  error: string | null
  reload: () => Promise<void>
}

const Ctx = createContext<StudentData | null>(null)

export function StudentDataProvider({ children }: { children: ReactNode }) {
  const { profile, staff } = useAuth()
  const [d, setD] = useState<Omit<StudentData, 'profile' | 'snapshot' | 'loading' | 'error' | 'reload'>>({
    record: null, applications: [], exceptions: [], cycles: [], personal: null, marks: [], documents: [],
    positions: [], positionApps: [], rounds: [], results: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!profile) return
    const email = profile.email.toLowerCase()
    const res = await Promise.all([
      supabase.from('ip_student_records').select('*').eq('email', email).maybeSingle(),
      supabase.from('ip_applications').select('*').eq('email', email).order('created_at', { ascending: false }),
      supabase.from('ip_exceptions').select('*').eq('email', email).order('created_at', { ascending: false }),
      supabase.from('ip_cycles').select('*').order('test_starts_at', { ascending: false }),
      supabase.from('ip_student_profiles').select('*').eq('email', email).maybeSingle(),
      supabase.from('ip_marks').select('*').eq('email', email),
      supabase.from('ip_documents').select('*').eq('email', email).order('created_at', { ascending: false }),
      supabase.from('ip_positions').select('*').order('created_at', { ascending: false }),
      supabase.from('ip_position_applications').select('*').eq('email', email),
      supabase.from('ip_rounds').select('*').order('seq'),
      supabase.from('ip_round_results').select('*').eq('email', email),
    ])
    // The first four existed before Phase 1; the rest may be missing until the new schema is applied.
    const err = res.slice(0, 4).find(r => r.error)?.error ?? res.find(r => r.error)?.error
    setError(err ? err.message : null)
    const [r, a, e, c, pi, m, docs, p, pa, rd, rr] = res
    setD({
      record: (r.data as StudentRecord) ?? null,
      applications: (a.data as Application[]) ?? [],
      exceptions: (e.data as ExceptionClaim[]) ?? [],
      cycles: (c.data as Cycle[]) ?? [],
      personal: (pi.data as StudentProfile) ?? null,
      marks: (m.data as Marks[]) ?? [],
      documents: (docs.data as StudentDocument[]) ?? [],
      positions: (p.data as Position[]) ?? [],
      positionApps: (pa.data as PositionApplication[]) ?? [],
      rounds: (rd.data as Round[]) ?? [],
      results: (rr.data as RoundResult[]) ?? [],
    })
    setLoading(false)
  }, [profile])

  useEffect(() => { reload() }, [reload])

  const snapshot = useMemo(() => (loading ? null : buildSnapshot({ ...d, campus: staff.campus })), [d, loading, staff.campus])
  return <Ctx.Provider value={{ profile, ...d, snapshot, loading, error, reload }}>{children}</Ctx.Provider>
}

export function useStudentData(): StudentData {
  const v = useContext(Ctx)
  if (!v) throw new Error('useStudentData must be used inside <StudentDataProvider>')
  return v
}

export const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
