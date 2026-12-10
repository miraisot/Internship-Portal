-- Dummy data for manual testing. INSERT-ONLY into portal (ip_*) tables.
-- Every row is tagged so scripts/test-data-cleanup.sql removes exactly these:
--   * students: ps616283@gmail.com and *@example.edu
--   * cycles, drives, readiness posts, assessments: name/title/company starts with "[TEST]"
--   * audit rows: changes->>'test' = 'true'
-- Never touches Web-Evaluator tables. Run: npm run db:test-data
begin;

-- ---------- students --------------------------------------------------------
insert into public.ip_student_records (email, name, uid, year, attendance_pct, cgpa, last_sem_sgpa, backlogs,
  last_cheating_date, last_disciplinary_date, campus, batch, branch, semester) values
 ('ps616283@gmail.com',   'Test Student (you)', 'T000', 2, 84, 8.6, 8.7, 0, null, null, 'RGIB', '2024-28', 'CSE', 3),
 ('rgib.a@example.edu',   '[TEST] Aarav Shah',  'T101', 2, 91, 9.1, 9.0, 0, null, null, 'RGIB', '2024-28', 'CSE', 3),
 ('rgib.b@example.edu',   '[TEST] Diya Patel',  'T102', 2, 62, 8.8, 8.9, 0, null, null, 'RGIB', '2024-28', 'CSE', 3),
 ('rgib.c@example.edu',   '[TEST] Kabir Rao',   'T103', 3, 88, 7.4, 7.6, 1, null, null, 'RGIB', '2023-27', 'CSE', 5),
 ('rgib.d@example.edu',   '[TEST] Meera Iyer',  'T104', 3, 86, 8.4, 8.5, 0, '2026-11-01', null, 'RGIB', '2023-27', 'AIML', 5),
 ('rgib.e@example.edu',   '[TEST] Rohan Gupta', 'T105', 3, 93, 8.9, 9.1, 0, null, null, 'RGIB', '2023-27', 'CSE', 5),
 ('ju.a@example.edu',     '[TEST] Ananya Sen',  'T201', 2, 80, 8.3, 8.4, 0, null, null, 'JU', '2024-28', 'CSE', 3),
 ('ju.b@example.edu',     '[TEST] Vihaan Das',  'T202', 1, 95, 9.4, 9.4, 0, null, null, 'JU', '2025-29', 'CSE', 1),
 ('ju.c@example.edu',     '[TEST] Isha Nair',   'T203', 3, 77, 8.2, 8.6, 0, null, null, 'JU', '2023-27', 'AIML', 5),
 ('hitech.a@example.edu', '[TEST] Arjun Mehta', 'T301', 2, 89, 8.7, 8.8, 0, null, null, 'Hi-Tech', '2024-28', 'CSE', 3),
 ('hitech.b@example.edu', '[TEST] Sara Khan',   'T302', 3, 70, 7.9, 8.1, 2, null, null, 'Hi-Tech', '2023-27', 'CSE', 5),
 ('hitech.c@example.edu', '[TEST] Neel Joshi',  'T303', 3, 82, 8.5, 8.4, 0, null, null, 'Hi-Tech', '2023-27', 'IT', 5)
on conflict (email) do nothing;

insert into public.ip_student_profiles (email, gender, dob, residence, mobile, address, parent_name, parent_mobile, linkedin, github, locked, verified_at) values
 ('ps616283@gmail.com', 'male', '2006-04-12', 'hostel', '9000000001', 'Test Hostel, Block A, Bhubaneswar', 'Test Parent', '9000000002',
  'https://linkedin.com/in/test', 'https://github.com/test', false, null),
 ('rgib.a@example.edu', 'male', '2006-01-05', 'day_scholar', '9000000101', 'Test address 1', 'Parent A', '9000000102', '', '', true, now()),
 ('rgib.b@example.edu', 'female', '2006-03-15', 'hostel', '9000000111', 'Test address 2', 'Parent B', '9000000112', '', '', false, null),
 ('rgib.e@example.edu', 'male', '2005-07-22', 'hostel', '9000000121', 'Test address 3', 'Parent E', '9000000122', '', '', true, now()),
 ('ju.a@example.edu', 'female', '2006-02-02', 'day_scholar', '9000000201', 'Test address 4', 'Parent JA', '9000000202', '', '', false, null),
 ('hitech.a@example.edu', 'male', '2006-06-30', 'hostel', '9000000301', 'Test address 5', 'Parent HA', '9000000302', '', '', true, now())
on conflict (email) do nothing;

-- marks: yours mostly approved, one pending; others mixed so Approvals has work
insert into public.ip_marks (email, term, score, board, passing_year, status, reviewed_at) values
 ('ps616283@gmail.com', 'class10', 92, 'CBSE', 2022, 'approved', now()),
 ('ps616283@gmail.com', 'class12', 88, 'CBSE', 2024, 'pending', null),
 ('ps616283@gmail.com', 'sem1', 8.5, 'Mirai', 2025, 'approved', now()),
 ('ps616283@gmail.com', 'sem2', 8.7, 'Mirai', 2025, 'approved', now()),
 ('rgib.a@example.edu', 'class10', 95, 'ICSE', 2022, 'approved', now()),
 ('rgib.a@example.edu', 'class12', 93, 'ISC', 2024, 'pending', null),
 ('rgib.b@example.edu', 'class10', 81, 'CBSE', 2022, 'pending', null),
 ('rgib.e@example.edu', 'sem1', 8.8, 'Mirai', 2024, 'approved', now()),
 ('rgib.e@example.edu', 'sem2', 9.0, 'Mirai', 2024, 'approved', now()),
 ('ju.a@example.edu', 'class12', 79, 'WBCHSE', 2024, 'pending', null),
 ('hitech.a@example.edu', 'class10', 90, 'BSE Odisha', 2022, 'approved', now())
on conflict (email, term) do nothing;

-- documents (dummy file paths: the rows show, but "Open" finds no file)
insert into public.ip_documents (email, kind, title, path, issued_on, status, reviewed_at) values
 ('ps616283@gmail.com', 'resume', 'Resume', 'test-data/resume.pdf', null, 'approved', now()),
 ('ps616283@gmail.com', 'certificate', 'Hackathon winner – Smart India', 'test-data/cert1.pdf', '2026-09-10', 'pending', null),
 ('rgib.a@example.edu', 'resume', 'Resume', 'test-data/resume-a.pdf', null, 'pending', null),
 ('rgib.e@example.edu', 'resume', 'Resume', 'test-data/resume-e.pdf', null, 'approved', now()),
 ('ju.a@example.edu', 'resume', 'Resume', 'test-data/resume-ja.pdf', null, 'pending', null),
 ('hitech.a@example.edu', 'certificate', 'AWS Cloud Practitioner', 'test-data/cert-ha.pdf', '2026-06-01', 'pending', null);

insert into public.ip_exceptions (email, kind, detail, certificate_url, certificate_date, status) values
 ('rgib.c@example.edu', 'hackathon', '[TEST] Smart India Hackathon – winner', 'https://example.edu/cert.pdf', '2026-10-15', 'pending');

-- ---------- selection cycles + applications ---------------------------------
with c as (
  insert into public.ip_cycles (name, campus, apply_until, test_starts_at, test_ends_at, status) values
   ('[TEST] Cycle 1 – Dec 2026 (RGIB)', 'RGIB', '2026-12-20', '2026-12-22', '2026-12-24', 'testing'),
   ('[TEST] Cycle 1 – Dec 2026 (JU)',   'JU',   '2026-12-20', '2026-12-22', '2026-12-24', 'open'),
   ('[TEST] Cycle 0 – Oct 2026 (Hi-Tech)', 'Hi-Tech', '2026-10-10', '2026-10-12', '2026-10-14', 'closed')
  returning id, campus)
insert into public.ip_applications (cycle_id, email, stage, eligibility, webdev_score, webdev_dsa_score, interview, pool_from, pool_until, failed_at)
select c.id, a.email, a.stage, '{"form_ok": true, "reasons": []}'::jsonb, a.ws, a.wd, a.iv::jsonb, a.pf::date, a.pu::date, a.fa::date
from c join (values
  ('RGIB', 'ps616283@gmail.com', 'test', null::numeric, null::numeric, '{}', null, null, null),
  ('RGIB', 'rgib.a@example.edu', 'interview', 78, 72, '{}', null, null, null),
  ('RGIB', 'rgib.e@example.edu', 'pool', 85, 80, '{"webdev":{"project":80,"resume":75,"communication":70}}', '2026-11-20', '2027-05-20', null),
  ('JU',   'ju.a@example.edu',   'applied', null, null, '{}', null, null, null),
  ('Hi-Tech', 'hitech.a@example.edu', 'placed', 82, 75, '{"webdev":{"project":85,"resume":80,"communication":78}}', '2026-10-20', '2027-04-20', null),
  ('Hi-Tech', 'hitech.c@example.edu', 'failed', 52, 40, '{}', null, null, '2026-10-14')
) as a(campus, email, stage, ws, wd, iv, pf, pu, fa) on a.campus = c.campus;

-- ---------- hiring pipeline (drives, rounds, results) -----------------------
with p as (
  insert into public.ip_positions (company, role, description, location, stipend, apply_by, status, campuses,
    hiring_status, pool_only, min_cgpa, max_backlogs, batches, stipend_amount) values
   ('[TEST] Acme Tech',  'SDE Intern', 'Full-stack internship, 6 months.', 'Bhubaneswar', '₹25,000 / month', '2026-12-28', 'open', '{RGIB}', 'active', false, 8, 0, '{}', 25000),
   ('[TEST] Globex',     'Data Analyst Intern', 'SQL + Python.', 'Remote', '₹15,000 / month', '2026-11-30', 'open', '{RGIB}', 'closed', false, 7.5, 1, '{}', 15000),
   ('[TEST] Initech',    'Frontend Intern', 'React internship.', 'Kolkata', '₹18,000 / month', '2026-12-31', 'open', '{JU}', 'active', false, 8, 0, '{}', 18000),
   ('[TEST] Umbrella Labs', 'Backend Intern', 'Node + Postgres.', 'Pune', '₹30,000 / month', '2026-10-30', 'closed', '{Hi-Tech}', 'closed', true, null, null, '{}', 30000)
  returning id, company),
r as (
  insert into public.ip_rounds (position_id, seq, name, kind, scheduled_at)
  select p.id, x.seq, x.name, x.kind, x.at::timestamptz from p join (values
    ('[TEST] Acme Tech', 1, 'Online test', 'aptitude', '2026-12-05 10:00+05:30'),
    ('[TEST] Acme Tech', 2, 'Coding round', 'coding', '2026-12-09 10:00+05:30'),
    ('[TEST] Acme Tech', 3, 'Technical interview', 'technical', '2026-12-14 11:00+05:30'),
    ('[TEST] Acme Tech', 4, 'HR', 'hr', null),
    ('[TEST] Globex', 1, 'Aptitude', 'aptitude', '2026-11-20 10:00+05:30'),
    ('[TEST] Globex', 2, 'Group discussion', 'group_discussion', '2026-11-25 10:00+05:30'),
    ('[TEST] Initech', 1, 'Assignment', 'assignment', '2026-12-10 10:00+05:30'),
    ('[TEST] Umbrella Labs', 1, 'Technical interview', 'technical', '2026-10-20 10:00+05:30'),
    ('[TEST] Umbrella Labs', 2, 'HR', 'hr', '2026-10-24 10:00+05:30')
  ) as x(company, seq, name, kind, at) on x.company = p.company
  returning id, position_id, seq),
apps as (
  insert into public.ip_position_applications (position_id, email, status)
  select p.id, x.email, x.status from p join (values
    ('[TEST] Acme Tech', 'ps616283@gmail.com', 'shortlisted'),
    ('[TEST] Acme Tech', 'rgib.a@example.edu', 'shortlisted'),
    ('[TEST] Acme Tech', 'rgib.e@example.edu', 'rejected'),
    ('[TEST] Globex', 'ps616283@gmail.com', 'rejected'),
    ('[TEST] Globex', 'rgib.a@example.edu', 'offered'),
    ('[TEST] Initech', 'ju.a@example.edu', 'applied'),
    ('[TEST] Initech', 'ju.c@example.edu', 'applied'),
    ('[TEST] Umbrella Labs', 'hitech.a@example.edu', 'accepted'),
    ('[TEST] Umbrella Labs', 'hitech.c@example.edu', 'rejected')
  ) as x(company, email, status) on x.company = p.company
  returning 1)
insert into public.ip_round_results (round_id, email, result, note)
select r.id, x.email, x.result, x.note from r join p on p.id = r.position_id join (values
  ('[TEST] Acme Tech', 1, 'ps616283@gmail.com', 'shortlisted', '78/100'),
  ('[TEST] Acme Tech', 2, 'ps616283@gmail.com', 'shortlisted', 'Solved 3/4'),
  ('[TEST] Acme Tech', 3, 'ps616283@gmail.com', 'pending', ''),
  ('[TEST] Acme Tech', 1, 'rgib.a@example.edu', 'shortlisted', '84/100'),
  ('[TEST] Acme Tech', 2, 'rgib.a@example.edu', 'shortlisted', ''),
  ('[TEST] Acme Tech', 1, 'rgib.e@example.edu', 'shortlisted', ''),
  ('[TEST] Acme Tech', 2, 'rgib.e@example.edu', 'not_shortlisted', 'Solved 1/4'),
  ('[TEST] Globex', 1, 'ps616283@gmail.com', 'shortlisted', ''),
  ('[TEST] Globex', 2, 'ps616283@gmail.com', 'not_shortlisted', ''),
  ('[TEST] Globex', 1, 'rgib.a@example.edu', 'shortlisted', ''),
  ('[TEST] Globex', 2, 'rgib.a@example.edu', 'shortlisted', ''),
  ('[TEST] Initech', 1, 'ju.a@example.edu', 'pending', ''),
  ('[TEST] Initech', 1, 'ju.c@example.edu', 'absent', ''),
  ('[TEST] Umbrella Labs', 1, 'hitech.a@example.edu', 'shortlisted', ''),
  ('[TEST] Umbrella Labs', 2, 'hitech.a@example.edu', 'shortlisted', ''),
  ('[TEST] Umbrella Labs', 1, 'hitech.c@example.edu', 'not_shortlisted', '')
) as x(company, seq, email, result, note) on x.company = p.company and x.seq = r.seq;

-- ---------- placement readiness ---------------------------------------------
insert into public.ip_readiness_posts (kind, title, body, link, campuses, years) values
 ('course', '[TEST] DSA Bootcamp – 4 weeks', 'Arrays to graphs, 3 sessions a week. Attendance counts for readiness.', 'https://example.edu/dsa', '{}', '{}'),
 ('criteria', '[TEST] Acme Tech eligibility', 'CGPA above 8, no active backlogs, 75% attendance.', '', '{RGIB}', '{2,3}'),
 ('announcement', '[TEST] Resume review day – 15 Dec', 'Bring a printed resume to the placement cell.', '', '{RGIB}', '{}'),
 ('announcement', '[TEST] JU mock interviews', 'Sign up on the sheet outside the lab.', '', '{JU}', '{}'),
 ('course', '[TEST] Aptitude crash course (3rd year)', 'Quant + logical reasoning.', 'https://example.edu/apti', '{}', '{3}');

-- ---------- skilling assessments --------------------------------------------
with a as (
  insert into public.ip_assessments (name, category, max_marks, held_on, campus, batch) values
   ('[TEST] Aptitude Test 1', 'Aptitude', 100, '2026-11-10', 'RGIB', ''),
   ('[TEST] DSA Mock 1', 'DSA', 50, '2026-11-24', 'RGIB', '2024-28'),
   ('[TEST] Communication', 'Communication', 20, '2026-11-28', 'RGIB', ''),
   ('[TEST] Aptitude Test 1', 'Aptitude', 100, '2026-11-12', 'JU', ''),
   ('[TEST] Aptitude Test 1', 'Aptitude', 100, '2026-11-14', 'Hi-Tech', '')
  returning id, campus, category)
insert into public.ip_assessment_scores (assessment_id, email, marks, remarks)
select a.id, x.email, x.marks, x.remarks from a join (values
  ('RGIB', 'Aptitude', 'ps616283@gmail.com', 74, 'Good in quant'),
  ('RGIB', 'DSA', 'ps616283@gmail.com', 38, ''),
  ('RGIB', 'Communication', 'ps616283@gmail.com', 15, 'Speak slower'),
  ('RGIB', 'Aptitude', 'rgib.a@example.edu', 88, ''),
  ('RGIB', 'DSA', 'rgib.a@example.edu', 44, ''),
  ('RGIB', 'Aptitude', 'rgib.b@example.edu', 61, ''),
  ('RGIB', 'Aptitude', 'rgib.e@example.edu', 92, ''),
  ('JU', 'Aptitude', 'ju.a@example.edu', 70, ''),
  ('JU', 'Aptitude', 'ju.c@example.edu', 55, ''),
  ('Hi-Tech', 'Aptitude', 'hitech.a@example.edu', 81, ''),
  ('Hi-Tech', 'Aptitude', 'hitech.b@example.edu', 47, 'Needs practice')
) as x(campus, category, email, marks, remarks) on x.campus = a.campus and x.category = a.category;

-- ---------- audit log samples (the trigger only logs admin actions in the app) ---
insert into public.ip_audit_log (at, actor_email, action, entity, entity_id, campus, student_email, changes) values
 (now() - interval '3 days', 'pankaj.sahu@msot.org', 'insert', 'positions', null, 'RGIB', null, '{"test":true,"company":"[TEST] Acme Tech","role":"SDE Intern"}'),
 (now() - interval '2 days', 'pankaj.sahu@msot.org', 'update', 'round_results', null, 'RGIB', 'ps616283@gmail.com', '{"test":true,"result":{"from":"pending","to":"shortlisted"}}'),
 (now() - interval '2 days', 'pankaj.sahu@msot.org', 'update', 'documents', null, 'RGIB', 'ps616283@gmail.com', '{"test":true,"status":{"from":"pending","to":"approved"}}'),
 (now() - interval '1 day',  'pankaj.sahu@msot.org', 'update', 'positions', null, 'RGIB', null, '{"test":true,"hiring_status":{"from":"active","to":"closed"}}'),
 (now() - interval '5 hours','pankaj.sahu@msot.org', 'export', 'positions', null, 'RGIB', null, '{"test":true,"summary":"[TEST] Acme Tech: 3 applicants, personal info not included"}');

commit;
