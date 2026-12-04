import { createContext, ReactNode, useContext, useMemo, useState } from 'react'
import { useAuth } from './auth'
import { collegesOf } from './access'
import type { Campus } from './types'

interface AdminCampus {
  /** '' = all the admin's colleges (every college for special admins) */
  campus: Campus | ''
  setCampus: (c: Campus | '') => void
  /** The admin's only college, when they have exactly one (they can't switch) */
  fixed: Campus | null
  /** Colleges this admin can pick: every college for special admins, else their own */
  colleges: Campus[]
  /** Label for '' in the switcher */
  allLabel: string
  /** Does a row of this college belong in the current view? */
  inView: (c: Campus | string | null | undefined) => boolean
  /** Is a drive / post open to these colleges in the current view? (empty = every college) */
  openTo: (campuses: Campus[]) => boolean
  /**
   * Is a student of this college (from their record) in the current view? With
   * no college picked, the database already returns only the admin's students,
   * so nothing is filtered (a student whose college comes from their profile
   * rather than the record still shows).
   */
  studentInView: (c: Campus | string | null | undefined) => boolean
}

const KEY = 'ip-admin-campus'
const Ctx = createContext<AdminCampus | null>(null)

/** One college filter for the whole admin console, kept across pages and reloads. */
export function AdminCampusProvider({ children }: { children: ReactNode }) {
  const { staff } = useAuth()
  const colleges = useMemo(() => collegesOf(staff), [staff])
  const fixed = !staff.super && colleges.length === 1 ? colleges[0] : null
  const [picked, setPicked] = useState<Campus | ''>(() => (localStorage.getItem(KEY) ?? '') as Campus | '')
  const campus: Campus | '' = fixed ?? ((colleges as string[]).includes(picked) ? picked : '')
  const setCampus = (c: Campus | '') => { setPicked(c); localStorage.setItem(KEY, c) }
  const inView = (c: string | null | undefined) => !campus || c === campus
  const openTo = (cs: Campus[]) => !campus || cs.length === 0 || cs.includes(campus)
  const studentInView = (c: string | null | undefined) => !!fixed || inView(c)
  const allLabel = staff.super ? 'All colleges' : 'All my colleges'
  return <Ctx.Provider value={{ campus, setCampus, fixed, colleges, allLabel, inView, openTo, studentInView }}>{children}</Ctx.Provider>
}

export function useAdminCampus(): AdminCampus {
  const v = useContext(Ctx)
  if (!v) throw new Error('useAdminCampus must be used inside <AdminCampusProvider>')
  return v
}
