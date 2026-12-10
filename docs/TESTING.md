# Phase 1 – manual test checklist

Automated checks run first. The steps below are what only a signed-in person can check.
Tick each box as you go and note anything wrong next to it.

## 0. Automated checks (already passing)

| Check | Command | Result |
|---|---|---|
| Eligibility + pipeline logic | `npm test` | 20 / 20 |
| Types + production build | `npm run build` | OK |
| Schema + security rules in a throwaway database | scratchpad `sqlcheck/check.mjs` | 64 / 64 |
| Live Supabase health (read-only) | scratchpad `live.mjs` | 9 / 9 |

## Quick start: dummy data

`npm run db:test-data` loads tagged dummy data in every section. Remove it with `npm run db:test-data -- --cleanup`.

The data covers:
- **ps616283@gmail.com**: an RGIB student in batch 2024-28. They are eligible and at the test stage of a cycle.
  - Acme Tech: shortlisted in round 2 of 4.
  - Globex: not shortlisted, and the company has closed hiring.
  - Resume approved, certificate and Class 12 pending, personal info filled, 3 assessment scores.
- **11 `@example.edu` students** across RGIB, JU and Hi-Tech, including:
  - one with low attendance, one with backlogs, one with a recent cheating case, and one first-year student;
  - one in the talent pool, one placed (Umbrella Labs) and one who failed.
- **Admin side**: 4 drives, 9 rounds, 5 readiness posts, 5 assessments, pending approvals, 1 exception claim and 5 sample audit entries.

Document files are placeholders, so clicking "Open" on a dummy resume finds no file. Upload a real PDF to test that.

## 1. Accounts you need

Use **4 separate logins** (a Mirai Evaluation account each). One email can't be both admin and student.

| Who | How to set up |
|---|---|
| **A – Special admin** | You (already set up). |
| **B – Approved admin, RGIB** | A adds them on **Admins** with role *Approved*, college *RGIB*. |
| **C – College admin, JU** | A adds them on **Admins** with role *College*, college *JU*. |
| **S1 – RGIB student** | In `docs/test-data/test-records.csv` replace `student1@example.edu` with their email. |
| **S6 – JU student** (optional) | Same, for `student6@example.edu`. |

Replace the other `@example.edu` rows with real test emails or leave them; rows without a login still show up for admins.

## 2. Special admin (A)

- [ ] Sidebar shows: Student snapshot, Analytics, Cycles, Records, Approvals, Exceptions, Hiring pipeline, Readiness, Assessments, Audit log, **Admins**. Badge says *Special admin*.
- [ ] **Admins**: add B (Approved, RGIB) and C (College, JU). Try to remove yourself → refused. Try to remove the only special admin → refused.
- [ ] **Records**: download the template, then upload `docs/test-data/test-records.csv` → 7 rows imported, Batch column filled.
- [ ] **Records → Marks**: upload `docs/test-data/test-marks.csv` → marks saved.
- [ ] **Student snapshot**: nothing shows until you pick a campus. Pick *RGIB* → batch dropdown appears; pick *2024-28* → batch summary (overall attendance, eligible count) + student rows. Click a row → snapshot tiles expand.
- [ ] Switch campus to *JU* and *Hi-Tech* → only that college's students.
- [ ] **Hiring pipeline**: create a drive for RGIB (company, role, min CGPA 8, open to eligible). Add 2 rounds (Aptitude, Technical). **Add all eligible** → S1 added, S2/S3/S4 not.
- [ ] Mark S1 *Shortlisted* in round 1. Export CSV **without** "Include personal info" → no mobile/address/gender columns. Export **with** it → confirm box appears, columns present.
- [ ] **Analytics**: drive and selections appear; numbers match what you entered.
- [ ] **Audit log**: entries for admin adds, drive, rounds, round result (shows from → to), both exports.

## 3. Approved admin, RGIB (B)

- [ ] Badge says *Approved admin · RGIB*. No **Admins** link. Opening `/admin/admins` directly → sent away.
- [ ] **Student snapshot**: campus dropdown only offers RGIB. No JU / Hi-Tech students anywhere (Records, Approvals, Analytics).
- [ ] **Hiring pipeline**: can create a drive, add rounds, set results, mark *Company closed hiring*.
- [ ] No college checkboxes when posting a drive; it is fixed to RGIB.

## 4. College admin, JU (C)

- [ ] Badge says *College admin · JU*. Sees only JU students (S5, S6).
- [ ] **Hiring pipeline**: view-only. No add/edit buttons; RGIB drive not visible.
- [ ] **Readiness**: post a course for JU → visible. **Assessments**: create one for JU, enter marks for S6.
- [ ] **Approvals**: approve S6's resume/marks once S6 uploads them (step 5).
- [ ] **Audit log**: only JU entries; none of RGIB's.

## 5. Student (S1, RGIB)

- [ ] **Header snapshot appears automatically on every page** (no extra click): Eligibility, Attendance 82%, CGPA 8.6, Selection cycle, Hiring pipeline, Approvals. College badge shows *RGIB*.
- [ ] **Eligibility**: "Eligibility by cycle" table shows eligible for the RGIB cycle.
- [ ] **Profile → Documents**: upload a resume PDF and a certificate → status *Pending*. After an admin approves → *Approved*, and the header Approvals tile updates.
- [ ] **Profile → Personal info**: fill gender, day scholar/hostel, mobile, address → saved. After an admin locks it, fields can't be edited.
- [ ] **Profile → Marks**: Class 10/12 editable until approved; Sem marks read-only (admin-entered).
- [ ] **Hiring pipeline**: sees the Acme drive: company, number of rounds, round types, "Shortlisted for round 2". After admin closes hiring → "Company closed hiring".
- [ ] **Readiness**: sees RGIB posts only. **Assessments**: sees own score only.

Optional with other students:
- [ ] S2 (60% attendance) → not eligible, reason shown. S4 (cheating 2026-11-01) → blocked by integrity window. S5 (1st year) → blocked.
- [ ] S6 (JU) sees no RGIB drives, posts or assessments.

## 6. After testing

Test rows live in the real Supabase project (portal `ip_*` tables only; Web-Evaluator data is untouched).
The app has no "delete drive" button. To clean up, mark the test drive's hiring as closed, or ask Claude to remove the test rows,
which means a reviewed SQL delete limited to the test emails and the test drive. Then upload the real Records sheet. Audit entries stay by design.
