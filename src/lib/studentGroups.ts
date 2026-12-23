// Students are identified by Student ID (uid): a student may have records under
// several emails (one per login). This groups records into one student per
// uid + college. Pure: no Supabase, no React.
import type { StudentRecord } from './types.ts'

export interface StudentGroup {
  key: string
  uid: string | null
  /** Every record (email) of the student, the most complete first */
  records: StudentRecord[]
  /** One view of the student: each field from the first record that has it */
  merged: StudentRecord
  /** Current student = attendance is on file (the 345 on the attendance report); the others are kept, just listed apart */
  current: boolean
}

const filled = (r: StudentRecord) => Object.values(r).filter(v => v != null && v !== '').length

export function groupStudents(records: StudentRecord[]): StudentGroup[] {
  const by = new Map<string, StudentRecord[]>()
  for (const r of records) {
    const uid = r.uid?.trim()
    const key = uid ? `${r.campus ?? ''}|${uid}` : `email|${r.email.toLowerCase()}`
    by.set(key, [...(by.get(key) ?? []), r])
  }
  return [...by].map(([key, rs]) => {
    const sorted = [...rs].sort((a, b) => filled(b) - filled(a) || a.email.localeCompare(b.email))
    const merged = { ...sorted[0] }
    for (const r of sorted.slice(1)) for (const [k, v] of Object.entries(r)) {
      const m = merged as unknown as Record<string, unknown>
      if (m[k] == null || m[k] === '') m[k] = v
    }
    return { key, uid: rs[0].uid?.trim() || null, records: sorted, merged, current: rs.some(r => r.attendance_pct != null) }
  })
}
