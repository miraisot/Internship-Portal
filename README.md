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
- **Positions** are open to the colleges ticked when posting. Only special admins may leave
  none ticked (= all colleges); other admins tick one or more of their own colleges.
- **Admins (3 levels, all in `ip_campus_admins`):**
  - **Special admin** – every college; manages the **Admins** page; can delete any data.
  - **Approved admin** – one or more colleges; everything a college admin does **plus** editing HR
    call details and the hiring pipeline (drives, rounds, round results, applicant status), and
    deleting student data of their colleges.
  - **College admin** – one or more colleges; records, approvals, exceptions, cycles, readiness,
    assessments. The hiring pipeline is view-only.
  - **Deleting student data** (records, profiles, marks, documents, exceptions, applications,
    round results, scores, resume files) is for special and approved admins only, enforced in the
    database. College admins can delete a cycle or assessment only while no student data hangs off it.
  - An admin's colleges are stored in `ip_campus_admins.campuses` (`campus` keeps the first, for
    older code). Admins with two or more colleges get the college switcher in the top bar, with
    "All my colleges". They can edit a drive or readiness post only if every college it is open
    to is one of theirs. To change an admin's colleges: **Admins → Edit** on their row.
  - **Web-Evaluator admins (`profiles.role = 'admin'`) get no portal access** unless added here.
    Add the first special admin once, either with `IP_SPECIAL_ADMINS=you@college.edu` in `.env`
    before `npm run db:apply`, or in the SQL editor:
    `insert into ip_campus_admins (email, role) values ('you@college.edu', 'special');`
- **Audit log:** every admin change to drives, rounds, results, applications, approvals,
  personal info and admin roles is written by a database trigger to `ip_audit_log`, plus
  every applicant export. Nobody can edit or delete it.
- **Privacy:** mobile, address, gender etc. (`ip_student_profiles`) are readable only by the
  student and their college's admins, and are left out of drive exports unless the admin ticks
  "Include personal info" (logged).
- College admins aren't Web-Evaluator admins, so linking tests, pushing assignments and
  pulling scores go through checked database functions (`ip_list_projects`,
  `ip_push_assignments`, `ip_pull_scores`), still insert-only for Web-Evaluator.

## Admin console

- **Layout:** left sidebar, and one **college filter** in the top bar that every admin page
  follows (remembered across pages). Special admins switch colleges; approved and college
  admins are fixed to their own.
- **Dashboard:** eligible and not eligible students (75%+ attendance, CGPA 8+, of current students), HR lead progress (how many leads got to contacted, interested, JD received, profile screening,
  drive), leads at each stage, drives by stage and mode, students and pending approvals, candidate outcomes,
  coordinators, follow-ups due, coming up. Numbers open the matching filtered list. **Customise** shows, hides and
  reorders sections, saved per admin in their browser. Rules are in `src/lib/leadOverview.ts`. The stages JD received,
  profile screening, virtual drive and campus drive need `npm run db:apply` (or `scripts/hr-lead-stages.sql`) first.
- **HR Call Details** (`ip_hr_leads`): companies the team is talking to, lead source / stage,
  coordinator, work mode (onsite / hybrid / remote) and next follow-up. A lead can be for several
  colleges and / or one outside the portal ("Others", typed). Admins of every ticked college see
  it; special admins and approved admins of its main college (the first one ticked) edit it. A
  lead for only an outside college is visible to special admins only.
  **Import CSV / Excel** adds up to 500 rows at once (template on the page): it previews every row,
  skips contacts that are already there, and only inserts, so existing leads are never changed.
- **Students are identified by Student ID (`uid`)**; email is only their login. Records → **Update students by
  Student ID** updates attendance, CGPA, SGPA etc. on every record with that ID (a student may have several
  emails): only the columns in the sheet, never blanking a value, nothing added or deleted, and a copy of the
  current values downloads first. The email import adds new students, changes only filled cells and refuses
  a Student ID that already belongs to another record. Run `npm run db:backup` before any bulk change.
- **Drive Details:** list, create / edit form and a page per drive (rounds, applicants, export).
  Feedback, note and company rating live in `ip_position_notes`, which students can't read.
- **Communication and timeline** (`ip_lead_logs`): a tab on each HR lead. Calls, emails, messages and meetings
  are logged with contact, result, note, stage and next follow-up; the timeline adds stage and detail changes from
  the audit log and the drives created. Entries can't be edited; the author or a special admin can delete one.
  Needs `npm run db:apply` (or `scripts/hr-lead-log.sql`) first.
- **Tasks / Overdue tasks:** follow-up calls from the HR leads' "next follow-up" date (overdue,
  today, next 7 days, later, no date); the sidebar shows the overdue count. **Log** adds an
  entry to the lead's communication log and sets the stage and next follow-up.
- **Applicants:** every student in every drive, with a count for each step (waiting for round 1, 2…,
  awaiting offer, selected, joined, rejected), drive / batch / status filters and CSV export.
- **Placed candidates:** students marked offered (Selected) or accepted (Joined), with CSV export.
- **Reports:** CSV downloads (placed candidates, drive summary, candidate pipeline, company-wise,
  college summary, HR leads, follow-ups due) for the college in the top bar. Every download is
  written to the audit log first; student mobile numbers and addresses are never included.

## Database changes and your data

`npm run db:apply` protects existing data: it first copies every `ip_*` table to
`backups/<time>/` (read-only; `npm run db:backup` does just this), then applies
`schema.sql` in one transaction and **rolls back if any table would lose a row**.
`schema.sql` only adds tables, columns, functions and policies. `backups/` holds student
personal data: it is git-ignored; keep it private.

## Setup

1. In the Supabase SQL editor of the Web-Evaluator project, run `supabase/schema.sql`
   (after Web-Evaluator's own schema). It only adds `ip_*` tables, two functions, a
   trigger and the private `ip-resumes` storage bucket.
2. `cp .env.example .env` and fill in the same URL and anon key as Web-Evaluator,
   plus Web-Evaluator's deployed URL.
3. `npm install && npm run dev` → http://localhost:5175
4. `npm test` runs the eligibility rule tests.

## Admin flow per cycle

1. **Records** → upload the Excel/CSV sheet (template downloadable). Columns:
   `email, name, uid, year, attendance_pct, cgpa, last_sem_sgpa, backlogs,
   last_cheating_date, last_disciplinary_date, campus, batch, branch, semester`.
   Marks (Class 10/12 %, Sem 1–8 SGPA) have their own sheet on the same page.
2. **Cycles** → create a cycle (dates default to 45 days after the last one), link
   the Web-Evaluator test project(s).
3. Students apply (server re-checks eligibility, uploads resume PDF + project links).
4. On the cycle page: Move to tests → Push to Web-Evaluator → grade in Web-Evaluator →
   Pull scores → Apply test results (60% overall and 60% DSA on both) → enter interview
   scores → Apply interview results (60% in every part) → talent pool for 6 months.
5. **Drives** → a new drive is open to every student of its colleges with 75% attendance and CGPA 8 or more, as soon
   as it is saved (or choose talent pool only); backlog and batch limits are optional. Admins approve resumes and certificates, but applying does not wait for it. Marking an applicant "accepted"
   removes them from the pool.

Failing sets `failed_at`, which blocks a new application for 2 months.
An approved exception is consumed by the application it unlocks (one-time use).
