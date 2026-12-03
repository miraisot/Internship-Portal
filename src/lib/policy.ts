// Numbers from "Mirai Internship Eligibility Program - Policy v1.0".
// The same thresholds are enforced on the server in supabase/schema.sql
// (ip_apply). Change both together.
export const POLICY = {
  minYear: 2,
  minAttendancePct: 75,
  minGpaExclusive: 8,          // CGPA > 8 OR last-semester SGPA > 8
  integrityWindowMonths: 3,    // cheating + disciplinary
  exceptionCertMaxAgeMonths: 6,
  passPct: 60,                 // each test overall, each DSA section, each interview part
  retakeGapMonths: 2,
  poolMonths: 6,
  cycleDays: 45,
} as const
