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
  batch?: string | null
  branch?: string | null
  semester?: number | null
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
  hiring_status: 'active' | 'closed'   // closed = company closed hiring
  pool_only: boolean
  min_cgpa: number | null
  max_backlogs: number | null
  batches: string[]           // empty = any batch
  stipend_amount: number | null
  hr_lead_id?: string | null
  interview_date?: string | null
  technology?: string
  openings?: number | null
  experience?: string
  qualification?: string
  mode?: DriveMode
  drive_stage?: DriveStage
  coordinator?: string
  created_at: string
}

export type DriveMode = 'campus' | 'virtual' | 'off_campus'
export const DRIVE_MODE_LABELS: Record<DriveMode, string> = { campus: 'Campus', virtual: 'Virtual', off_campus: 'Off-campus' }
export type DriveStage = 'planned' | 'scheduled' | 'ongoing' | 'completed' | 'cancelled'
export const DRIVE_STAGE_LABELS: Record<DriveStage, string> = {
  planned: 'Planned', scheduled: 'Scheduled', ongoing: 'Ongoing', completed: 'Completed', cancelled: 'Cancelled',
}
export type CompanyRating = '' | 'good' | 'average' | 'poor'
export const COMPANY_RATING_LABELS: Record<Exclude<CompanyRating, ''>, string> = { good: 'Good company', average: 'Average', poor: 'Not recommended' }

/** Staff-only notes on a drive (never readable by students). */
export interface PositionNotes {
  position_id: string
  company_rating: CompanyRating
  video_testimonial: boolean
  feedback: string
  note: string
}

export const TECHNOLOGIES = [
  'Web Development (MERN)', 'Full Stack Java', 'Python / Django', 'Data Science / AI-ML', 'Agentic AI',
  'Android / Flutter', 'UI / UX Design', 'DevOps / Cloud', 'QA / Testing', 'Digital Marketing', 'Other',
] as const

export type LeadSource = 'linkedin' | 'referral' | 'cold_call' | 'job_portal' | 'email' | 'website' | 'alumni' | 'walk_in' | 'other'
export const LEAD_SOURCE_LABELS: Record<LeadSource, string> = {
  linkedin: 'LinkedIn', referral: 'Referral', cold_call: 'Cold call', job_portal: 'Job portal', email: 'Email',
  website: 'Company website', alumni: 'Alumni', walk_in: 'Walk-in', other: 'Other',
}
/** In the order a lead normally moves. jd_received .. campus_drive need the latest database update. */
export type LeadStage = 'new' | 'contacted' | 'follow_up' | 'interested' | 'jd_received' | 'profile_screening' | 'virtual_drive' | 'campus_drive'
  | 'drive_scheduled' | 'not_interested' | 'closed'
export const LEAD_STAGE_LABELS: Record<LeadStage, string> = {
  new: 'New', contacted: 'Contacted', follow_up: 'Follow-up', interested: 'Interested',
  jd_received: 'JD received', profile_screening: 'Profile screening', virtual_drive: 'Virtual drive', campus_drive: 'Campus drive',
  drive_scheduled: 'Drive scheduled', not_interested: 'Not interested', closed: 'Closed',
}

/** HR call details: a company the placement team is in touch with. */
/** One person at a company (HR, talent acquisition, manager…). */
export interface HrContact { name: string; designation: string; mobile: string; email: string }

export interface HrLead {
  id: string
  /** Main college (the first one picked), which decides who may edit; null when only an outside college is set. */
  campus: Campus | null
  /** Every portal college this lead is for, main one first; missing before the database update. */
  campuses?: Campus[]
  /** "Others": a college outside the portal, as typed; missing before the database update. */
  other_college?: string
  /** Hybrid, onsite or remote; missing before the database update. */
  work_mode?: WorkMode | ''
  company: string
  hr_name: string
  hr_mobile: string
  hr_email: string
  /** Designation of the main contact; missing before the database update. */
  hr_designation?: string
  /** Contacts after the main one (hr_name / hr_mobile / hr_email); missing before the database update. */
  contacts?: HrContact[]
  address: string
  lead_source: LeadSource
  technology: string
  coordinator: string
  lead_stage: LeadStage
  lead_date: string
  next_follow_up: string | null
  remark: string
  created_at: string
  updated_at: string
}

export type LogKind = 'call' | 'email' | 'whatsapp' | 'linkedin' | 'meeting' | 'note'
export const LOG_KIND_LABELS: Record<LogKind, string> = { call: 'Call', email: 'Email', whatsapp: 'WhatsApp', linkedin: 'LinkedIn', meeting: 'Meeting', note: 'Note' }
export type LogOutcome = 'connected' | 'no_answer' | 'busy' | 'call_back' | 'wrong_number'
export const LOG_OUTCOME_LABELS: Record<LogOutcome, string> = { connected: 'Connected', no_answer: 'No answer', busy: 'Busy', call_back: 'Asked to call back', wrong_number: 'Wrong number' }
/** One call, email, message or meeting with a lead (ip_lead_logs). */
export interface LeadLog {
  id: string
  lead_id: string
  kind: LogKind
  /** Calls only */
  outcome: LogOutcome | ''
  contact: string
  note: string
  happened_at: string
  created_by: string
  by_name: string
  created_at: string
}

export type WorkMode = 'onsite' | 'hybrid' | 'remote'
export const WORK_MODE_LABELS: Record<WorkMode, string> = { onsite: 'Onsite', hybrid: 'Hybrid', remote: 'Remote' }
export type AdminRole = 'special' | 'approved' | 'college'
export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  special: 'Special admin', approved: 'Approved admin', college: 'College admin',
}
/** campus = first of campuses (kept for older code). campuses is missing until the multi-college database update runs. */
export interface CampusAdmin { email: string; campus: Campus | null; campuses?: Campus[]; role: AdminRole; created_at: string }

/** Who the signed-in user is in the portal (from ip_whoami()). super = special admin. */
export interface Staff {
  super: boolean
  role: AdminRole | null
  /** First of admin_campuses (kept for older code paths) */
  admin_campus: Campus | null
  /** Colleges an approved / college admin works with ([] for special admins and students) */
  admin_campuses: Campus[]
  campus: Campus | null
}

export interface PositionApplication {
  id: string
  position_id: string
  email: string
  status: 'applied' | 'shortlisted' | 'offered' | 'accepted' | 'rejected' | 'withdrawn'
  created_at: string
}

/** Web-Evaluator project row (only what the portal needs). */
export interface WebEvalProject { id: string; title: string; project_type: string }

export type ReviewStatus = 'pending' | 'approved' | 'rejected'

export interface StudentProfile {
  email: string
  gender: 'male' | 'female' | 'other' | 'prefer_not' | null
  dob: string | null
  residence: 'day_scholar' | 'hostel' | null
  mobile: string
  address: string
  parent_name: string
  parent_mobile: string
  linkedin: string
  github: string
  locked: boolean
  verified_at: string | null
  updated_at?: string
}
export const GENDER_LABELS = { male: 'Male', female: 'Female', other: 'Other', prefer_not: 'Prefer not to say' } as const
export const RESIDENCE_LABELS = { day_scholar: 'Day scholar', hostel: 'Hostel' } as const

export const TERMS = ['class10', 'class12', 'sem1', 'sem2', 'sem3', 'sem4', 'sem5', 'sem6', 'sem7', 'sem8'] as const
export type Term = typeof TERMS[number]
export const termLabel = (t: Term) => (t === 'class10' ? 'Class 10' : t === 'class12' ? 'Class 12' : `Semester ${t.slice(3)}`)
export const isSchoolTerm = (t: Term) => t === 'class10' || t === 'class12'

export interface Marks {
  email: string
  term: Term
  score: number | null        // % for Class 10/12, SGPA for semesters
  board: string
  passing_year: number | null
  backlogs: number
  proof_path: string
  status: ReviewStatus
  review_note: string
  updated_at?: string
}

export interface StudentDocument {
  id: string
  email: string
  kind: 'resume' | 'certificate'
  title: string
  path: string
  issued_on: string | null
  status: ReviewStatus
  review_note: string
  created_at: string
}

export type RoundKind = 'aptitude' | 'coding' | 'technical' | 'group_discussion' | 'hr' | 'assignment' | 'other'
export const ROUND_KIND_LABELS: Record<RoundKind, string> = {
  aptitude: 'Aptitude', coding: 'Coding', technical: 'Technical interview', group_discussion: 'Group discussion',
  hr: 'HR interview', assignment: 'Assignment', other: 'Other',
}
export interface Round { id: string; position_id: string; seq: number; name: string; kind: RoundKind; scheduled_at: string | null }

export type RoundResultValue = 'pending' | 'shortlisted' | 'not_shortlisted' | 'absent'
export const ROUND_RESULT_LABELS: Record<RoundResultValue, string> = {
  pending: 'Awaiting result', shortlisted: 'Shortlisted', not_shortlisted: 'Not shortlisted', absent: 'Absent',
}
export interface RoundResult { round_id: string; email: string; result: RoundResultValue; note: string }

export interface ReadinessPost {
  id: string
  kind: 'course' | 'criteria' | 'announcement'
  title: string
  body: string
  link: string
  campuses: Campus[]
  years: number[]
  created_at: string
}
export const READINESS_LABELS = { course: 'Course', criteria: 'Eligibility criteria', announcement: 'Announcement' } as const

export interface Assessment { id: string; name: string; category: string; max_marks: number; held_on: string | null; campus: Campus; batch: string; created_at: string }
export interface AssessmentScore { assessment_id: string; email: string; marks: number | null; remarks: string }

export interface AuditEntry {
  id: number
  at: string
  actor_email: string | null
  action: 'insert' | 'update' | 'delete' | 'export'
  entity: string
  entity_id: string | null
  campus: string | null
  student_email: string | null
  changes: Record<string, unknown>
}
