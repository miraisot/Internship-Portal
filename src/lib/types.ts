export const CAMPUSES = ['Hi-Tech', 'RGIB', 'JU'] as const
export type Campus = typeof CAMPUSES[number]

export interface Profile {
  id: string
  email: string
  role: 'student' | 'admin'
  full_name?: string | null
}

export interface StudentRecord {
  email: string
  name: string | null
  uid: string | null
  year: number | null
  attendance_pct: number | null
  cgpa: number | null
  last_sem_sgpa: number | null
  backlogs: number
  last_cheating_date: string | null
  last_disciplinary_date: string | null
  campus: Campus | null
  imported_at?: string
}

export type ExceptionKind = 'gsoc' | 'lfx' | 'maintainer' | 'hackathon'
export const EXCEPTION_LABELS: Record<ExceptionKind, string> = {
  gsoc: 'Google Summer of Code',
  lfx: 'LFX Mentorship',
  maintainer: 'Maintainer at an approved open-source org',
  hackathon: 'National-level hackathon winner',
}

export interface ExceptionClaim {
  id: string
  email: string
  kind: ExceptionKind
  detail: string
  certificate_url: string
  certificate_date: string
  status: 'pending' | 'approved' | 'rejected'
  review_note: string
  used_at: string | null
  created_at: string
}

export type CycleStatus = 'open' | 'testing' | 'interviewing' | 'closed'
export interface Cycle {
  id: string
  name: string
  apply_until: string
  test_starts_at: string
  test_ends_at: string
  webdev_project_id: string | null
  agentic_project_id: string | null
  status: CycleStatus
  campus: Campus | null
  created_at: string
}

export type Stage = 'applied' | 'test' | 'interview' | 'pool' | 'placed' | 'failed' | 'withdrawn' | 'expired'
export const STAGE_LABELS: Record<Stage, string> = {
  applied: 'Applied', test: 'Test', interview: 'Interview', pool: 'In talent pool',
  placed: 'Placed', failed: 'Not selected', withdrawn: 'Withdrawn', expired: 'Pool expired',
}

export interface InterviewParts { project?: number | null; resume?: number | null; communication?: number | null }
export interface InterviewScores { webdev?: InterviewParts; agentic?: InterviewParts }

export interface Application {
  id: string
  cycle_id: string
  email: string
  stage: Stage
  exception_id: string | null
  eligibility: { form_ok?: boolean; reasons?: string[] }
  resume_url: string
  webdev_project_repo: string
  webdev_project_live: string
  agentic_project_repo: string
  agentic_project_live: string
  webdev_score: number | null
  webdev_dsa_score: number | null
  agentic_score: number | null
  agentic_dsa_score: number | null
  interview: InterviewScores
  pool_from: string | null
  pool_until: string | null
  failed_at: string | null
  notes: string
  created_at: string
}

export interface Position {
  id: string
  company: string
  role: string
  description: string
  location: string
  stipend: string
  apply_by: string | null
  status: 'open' | 'closed'
  campuses: Campus[]          // empty = open to every college
  created_at: string
}

export interface CampusAdmin { email: string; campus: Campus; created_at: string }

/** Who the signed-in user is in the portal (from ip_whoami()). */
export interface Staff { super: boolean; admin_campus: Campus | null; campus: Campus | null }

export interface PositionApplication {
  id: string
  position_id: string
  email: string
  status: 'applied' | 'shortlisted' | 'offered' | 'accepted' | 'rejected' | 'withdrawn'
  created_at: string
}

/** Web-Evaluator project row (only what the portal needs). */
export interface WebEvalProject { id: string; title: string; project_type: string }
