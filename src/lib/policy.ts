// Numbers from "Mirai Internship Eligibility Program - Policy v1.0".
// The same thresholds are enforced on the server in supabase/schema.sql
// (ip_apply for cycles, ip_meets_drive for drives). Change both together.
export const POLICY = {
  minYear: 2,
  minAttendancePct: 75,
  minCgpa: 8,                  // 8 or more
  integrityWindowMonths: 3,    // cheating + disciplinary
  exceptionCertMaxAgeMonths: 6,
  passPct: 60,                 // each test overall, each DSA section, each interview part
  retakeGapMonths: 2,
  poolMonths: 6,
  cycleDays: 45,
} as const
