# Mirai Internship Portal

Students check their eligibility, apply to a selection cycle, track their stage,
and (once in the talent pool) apply to open internship positions. Admins import
student records from Excel, review exception claims, run each 45-day cycle and
post positions.

Implements "Mirai Internship Eligibility Program - Policy v1.0". Thresholds live
in `src/lib/policy.ts` **and** in `ip_apply()` in `supabase/schema.sql`; change both.

## How it connects to Web-Evaluator

Both apps use **the same Supabase project**:

- Same logins and the same `profiles.role = 'admin'` flag.
- A cycle links one Web-Evaluator project as its Web Dev test (and optionally one as
  the Agentic AI test). **Push to Web-Evaluator** creates `assignments` rows for every
  student at the test stage, using the cycle's test window. Students take the test in
  Web-Evaluator as usual.
- **Pull scores** reads `submissions` + `evaluations`: overall % = `total / max_total`.
  The DSA % is read from the rubric key `dsa` (with optional `dsa_max`) when present;
  otherwise the admin types it in.
- The portal only ever INSERTS new Web-Evaluator assignments. It never updates or
  deletes existing assignments, submissions or grades (an assignment that already
  exists for a student is left as it is).

## Colleges (Hi-Tech, RGIB, JU)

- **Student's college:** the `campus` column of the import sheet; if blank, the campus on
  their Web-Evaluator profile, then the Web-Evaluator roster. Students with no college
  can't apply.
- **Cycles** belong to one college. Students only see and apply to their own college's cycles.
- **Positions** are open to the colleges ticked when posting (none ticked = all colleges).
- **Admins:** Web-Evaluator admins (`profiles.role = 'admin'`) see every college and manage
  the **College admins** page. A college admin (added by email there) sees and manages
  only their college: records, exceptions, cycles, applicants, positions and resumes.
- College admins aren't Web-Evaluator admins, so linking tests, pushing assignments and
  pulling scores go through checked database functions (`ip_list_projects`,
  `ip_push_assignments`, `ip_pull_scores`), still insert-only for Web-Evaluator.

## Roles
| Role | Who | Sees |
|---|---|---|
| Super admin | Web-Evaluator admins (`profiles.role = 'admin'`) | Everything, all colleges; manages the Team page |
| College admin | Added on Team | Their college's students, exceptions, cycles, applicants, positions + Companies |
| Placement coordinator | Added on Team | Runs placements end to end for **all** colleges: Dashboard, Companies & calls (can delete companies and any log entry), Positions and applicants, the placement Change log, and who is in the talent pool (read-only). Not student records, exceptions or cycles. |

The admin area opens on the **Dashboard**. It shows placement analytics (companies, open positions, talent pool, applicants, shortlisted, offers, placed, success rate = placed ÷ students who applied), follow-up tasks, recent calls, companies by stage, applications by status, placements and interactions per month, placed students, and a CSV report.

## Keeping data right
- **Change log** (Records → Change log): every add, edit and delete on portal data is recorded automatically by the database, with who did it and when. Edits store only the fields that changed (old → new). Deletes keep a full copy, so anything removed can be restored. Log entries can't be edited or removed through the app. Super admins see every area; coordinators see companies, contacts, calls, positions and applicants. You can filter by area, action, person and dates, and download it as a CSV. Each company page also has its own **Change history**.
- **Data to fix** (Dashboard) lists the gaps: active companies with no next follow-up, companies with no contact or no owner, contacts with no email or phone, open positions past their apply-by date, and applicants still "applied" after 14 days.
- **Rules the database enforces:** emails and phone numbers must be valid, names can't be blank, company names are unique, and the same contact email can't be added twice to one company.

## Company outreach (Companies tab)
A shared pipeline for the placement team, open to every staff member. College admins see all companies too.
- **Company stages:** Not contacted → No response / Call back later / Not hiring now → Hiring (JD awaited) → JD received → Profiles shared → Interviews on → Hired from us, or Closed.
- **Contacts:** each company can have several, marked warm, cold or unknown.
- **Log an interaction** (call, email, meeting, LinkedIn, note or feedback). Choosing an outcome moves the company to that stage and pre-fills the next follow-up. The defaults are in `src/lib/crm.ts`: no response gets 3 days, call back later 1 month, not hiring 3 months. Change the date if the company gave one.
- **Follow-ups due** at the top lists every company whose follow-up is today or overdue.
- **Adding a JD** on a company creates a position linked to it. The company page then counts applied, shortlisted, offered and accepted students per JD. Feedback entries carry a 1–5 rating, and the page shows the average.
- **Industry and Location** are dropdowns. The lists are in `src/lib/crm.ts`, and "Other…" lets you type anything else.
- **Sample data:** `npm run db:sample` adds 7 example companies, each ending in "(sample)", one at every stage, with contacts, call history, feedback and follow-ups that are overdue, due today and coming up. Their positions are closed, so students never see them. `npm run db:sample:remove` deletes them, and real companies are not touched.

## Setup

1. In the Supabase SQL editor of the Web-Evaluator project, run `supabase/schema.sql`
   (after Web-Evaluator's own schema). It only adds `ip_*` tables, two functions, a
   trigger and the private `ip-resumes` storage bucket.
2. `cp .env.example .env` and fill in the same URL and anon key as Web-Evaluator,
   plus Web-Evaluator's deployed URL.
3. `npm install && npm run dev` → http://localhost:5175
4. `npm test` runs the eligibility rule tests.

## Admin flow per cycle

1. **Students** → upload the Excel/CSV sheet (template downloadable). Columns:
   `email, name, uid, year, attendance_pct, cgpa, last_sem_sgpa, backlogs,
   last_cheating_date, last_disciplinary_date, campus`.
2. **Cycles** → create a cycle (dates default to 45 days after the last one), link
   the Web-Evaluator test project(s).
3. Students apply (server re-checks eligibility, uploads resume PDF + project links).
4. On the cycle page: Move to tests → Push to Web-Evaluator → grade in Web-Evaluator →
   Pull scores → Apply test results (60% overall and 60% DSA on both) → enter interview
   scores → Apply interview results (60% in every part) → talent pool for 6 months.
5. **Positions** → post roles; pool students apply; marking an applicant "accepted"
   removes them from the pool.

Failing sets `failed_at`, which blocks a new application for 2 months.
An approved exception is consumed by the application it unlocks (one-time use).
