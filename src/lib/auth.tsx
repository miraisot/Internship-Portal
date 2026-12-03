import { createContext, useContext, useEffect, useState, ReactNode } from 'react'
import { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Profile, Staff } from './types'

interface AuthCtx {
  session: Session | null
  profile: Profile | null
  /** super = Web-Evaluator admin (all colleges); admin_campus = college admin; campus = own college as a student */
  staff: Staff
  isStaff: boolean
  loading: boolean
  signOut: () => Promise<void>
}

const NO_STAFF: Staff = { super: false, admin_campus: null, campus: null }
const Ctx = createContext<AuthCtx>({ session: null, profile: null, staff: NO_STAFF, isStaff: false, loading: true, signOut: async () => {} })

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
      // If ip_whoami isn't deployed yet, fall back to the Web-Evaluator admin flag.
      setStaff((w.data as Staff | null) ?? { ...NO_STAFF, super: prof?.role === 'admin' })
      setLoading(false)
    })
  }, [session])

  async function signOut() { await supabase.auth.signOut() }

  const isStaff = staff.super || !!staff.admin_campus
  return <Ctx.Provider value={{ session, profile, staff, isStaff, loading, signOut }}>{children}</Ctx.Provider>
}

export const useAuth = () => useContext(Ctx)
