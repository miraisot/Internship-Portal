// Who may see and change what, per college. Mirrors the database rules in
// supabase/schema.sql (ip_can_manage, ip_can_edit_pipeline, ip_positions_admin,
// ip_ready_admin); the database still enforces them. Pure: no Supabase, no React.
import { CAMPUSES, type AdminRole, type Campus, type Staff } from './types.ts'

const isCampus = (c: unknown): c is Campus => (CAMPUSES as readonly unknown[]).includes(c)

/** Staff from ip_whoami(). Older databases send only admin_campus (one college). */
export function staffFromWhoami(w: Partial<Record<keyof Staff, unknown>> | null | undefined): Staff {
  const list = Array.isArray(w?.admin_campuses) ? w.admin_campuses.filter(isCampus)
    : isCampus(w?.admin_campus) ? [w.admin_campus] : []
  const admin_campuses = [...new Set(list)].sort() as Campus[]
  return {
    super: w?.super === true,
    role: (['special', 'approved', 'college'] as unknown[]).includes(w?.role) ? (w!.role as AdminRole) : null,
    admin_campus: admin_campuses[0] ?? null,
    admin_campuses,
    campus: isCampus(w?.campus) ? w.campus : null,
  }
}

/** Colleges this admin works with: every college for special admins. */
export const collegesOf = (s: Staff): Campus[] => (s.super ? [...CAMPUSES] : s.admin_campuses)

/** Records, approvals, cycles, HR leads (read) for this college. */
export const canManage = (s: Staff, c: string | null | undefined) =>
  s.super || (!!c && (s.admin_campuses as string[]).includes(c))

/** Hiring pipeline for this college: HR leads, round results, applicants. */
export const canEditPipelineIn = (s: Staff, c: string | null | undefined) =>
  s.super || (s.role === 'approved' && canManage(s, c))

/** A drive open to these colleges: an approved admin must manage every one (and "every college" is special-only). */
export const canEditDriveFor = (s: Staff, campuses: readonly string[]) =>
  s.super || (s.role === 'approved' && campuses.length > 0 && campuses.every(c => canManage(s, c)))

/** A readiness post for these colleges: any admin who manages every one of them. */
export const canEditPostFor = (s: Staff, campuses: readonly string[]) =>
  s.super || (campuses.length > 0 && campuses.every(c => canManage(s, c)))
