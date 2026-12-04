import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile, Staff } from './types'
import { staffFromWhoami } from './access'

interface AuthCtx {
  session: Session | null
  profile: Profile | null
  /** super = special admin (all colleges); role = portal admin level; admin_campuses = their colleges; campus = own college as a student */
  staff: Staff
  isStaff: boolean
  /** May edit the hiring pipeline (special or approved admin) */
  canEditPipeline: boolean
  loading: boolean
  signOut: () => Promise<void>
}

const NO_STAFF: Staff = staffFromWhoami(null)
const Ctx = createContext<AuthCtx>({ session: null, profile: null, staff: NO_STAFF, isStaff: false, canEditPipeline: false, loading: true, signOut: async () => {} })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [staff, setStaff] = useState<Staff>(NO_STAFF)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') {
        setSession(prev => (prev?.user.id === s?.user.id ? prev : s))
        if (!s) { setProfile(null); setStaff(NO_STAFF); setLoading(false) }
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!session) return
    Promise.all([
      supabase.from('profiles').select('id, email, role, full_name').eq('id', session.user.id).maybeSingle(),
      supabase.rpc('ip_whoami'),
    ]).then(([p, w]) => {
      const prof = p.data as Profile | null
      setProfile(prof)
      // Portal admin rights come only from ip_campus_admins (via ip_whoami).
      // Web-Evaluator admins (profiles.role = 'admin') are NOT portal admins.
      setStaff(staffFromWhoami(w.data as Partial<Staff> | null))
      setLoading(false)
    })
  }, [session])

  async function signOut() { await supabase.auth.signOut() }

  const isStaff = staff.super || staff.admin_campuses.length > 0
  /** May edit the hiring pipeline in at least one college; per college use canEditPipelineIn */
  const canEditPipeline = staff.super || (staff.role === 'approved' && staff.admin_campuses.length > 0)
  return <Ctx.Provider value={{ session, profile, staff, isStaff, canEditPipeline, loading, signOut }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
