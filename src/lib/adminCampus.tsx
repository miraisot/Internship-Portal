import { createContext, ReactNode, useContext, useState } from 'react'
import { useAuth } from './auth'
import { CAMPUSES, type Campus } from './types'

interface AdminCampus {
  /** '' = all colleges (special admins only) */
  campus: Campus | ''
  setCampus: (c: Campus | '') => void
  /** The admin's own college when they can't switch (approved / college admins) */
  fixed: Campus | null
  /** Does a row of this college belong in the current view? */
  inView: (c: Campus | string | null | undefined) => boolean
  /** Is a drive / post open to these colleges in the current view? (empty = every college) */
  openTo: (campuses: Campus[]) => boolean
  /**
   * Is a student of this college (from their record) in the current view? Admins
   * fixed to one college already get only their students from the database, so
   * nothing is filtered for them (a student whose college comes from their
   * profile rather than the record still shows).
   */
  studentInView: (c: Campus | string | null | undefined) => boolean
}

const KEY = 'ip-admin-campus'
const Ctx = createContext<AdminCampus | null>(null)

/** One college filter for the whole admin console, kept across pages and reloads. */
export function AdminCampusProvider({ children }: { children: ReactNode }) {
  const { staff } = useAuth()
  const fixed = staff.super ? null : staff.admin_campus
  const [picked, setPicked] = useState<Campus | ''>(() => {
    const v = localStorage.getItem(KEY) ?? ''
    return (CAMPUSES as readonly string[]).includes(v) ? (v as Campus) : ''
  })
  const campus = fixed ?? picked
  const setCampus = (c: Campus | '') => { setPicked(c); localStorage.setItem(KEY, c) }
  const inView = (c: string | null | undefined) => !campus || c === campus
  const openTo = (cs: Campus[]) => !campus || cs.length === 0 || cs.includes(campus)
  const studentInView = (c: string | null | undefined) => !!fixed || inView(c)
  return <Ctx.Provider value={{ campus, setCampus, fixed, inView, openTo, studentInView }}>{children}</Ctx.Provider>
}

export function useAdminCampus(): AdminCampus {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAdminCampus must be used inside <AdminCampusProvider>')
  return v
}
