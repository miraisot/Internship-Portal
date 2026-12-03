import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import { useAuth } from './auth'
import type { Application, Cycle, ExceptionClaim, StudentRecord } from './types'

/** Everything the student pages need, loaded under the student's own RLS. */
export function useStudentData() {
  const { profile } = useAuth()
  const [record, setRecord] = useState<StudentRecord | null>(null)
  const [applications, setApplications] = useState<Application[]>([])
  const [exceptions, setExceptions] = useState<ExceptionClaim[]>([])
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    if (!profile) return
    setLoading(true)
    const email = profile.email.toLowerCase()
    const [r, a, e, c] = await Promise.all([
      supabase.from('ip_student_records').select('*').eq('email', email).maybeSingle(),
      supabase.from('ip_applications').select('*').eq('email', email).order('created_at', { ascending: false }),
      supabase.from('ip_exceptions').select('*').eq('email', email).order('created_at', { ascending: false }),
      supabase.from('ip_cycles').select('*').order('test_starts_at', { ascending: false }),
    ])
    const err = r.error || a.error || e.error || c.error
    setError(err ? err.message : null)
    setRecord((r.data as StudentRecord) ?? null)
    setApplications((a.data as Application[]) ?? [])
    setExceptions((e.data as ExceptionClaim[]) ?? [])
    setCycles((c.data as Cycle[]) ?? [])
    setLoading(false)
  }, [profile])

  useEffect(() => { reload() }, [reload])
  return { profile, record, applications, exceptions, cycles, loading, error, reload }
}

export const fmtDate = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'
export const fmtDateTime = (s: string | null | undefined) =>
  s ? new Date(s).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'
