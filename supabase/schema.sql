-- =====================================================================
-- Mirai Internship Portal - Supabase schema
--
-- Runs in the SAME Supabase project as Web-Evaluator. It reuses that
-- project's profiles table, is_admin() and current_email() helpers, and
-- writes exam rows into its assignments table. Every portal table is
-- prefixed ip_ so nothing here collides with Web-Evaluator.
--
-- Run AFTER Web-Evaluator's schema.sql. Idempotent: safe to re-run.
-- =====================================================================

-- ---------- Student academic records (imported from Excel) ------------
-- One row per student, replaced on every import. Source of truth for the
-- policy's form rules (§2, §3).
create table if not exists public.ip_student_records (
  email text primary key,                       -- lowercased
  name text,
  uid text,
  year int,                                     -- 1, 2, 3, 4
  attendance_pct numeric,                       -- rolling MT-semester %
  cgpa numeric,
  last_sem_sgpa numeric,
  backlogs int not null default 0,              -- UT backlogs
  last_cheating_date date,                      -- most recent confirmed case
  last_disciplinary_date date,                  -- most recent action / CoC violation
  imported_at timestamptz not null default now(),
  imported_by uuid references public.profiles(id) on delete set null
);

-- ---------- Exceptions (policy §4) -------------------------------------
create table if not exists public.ip_exceptions (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  kind text not null check (kind in ('gsoc','lfx','maintainer','hackathon')),
  detail text not null default '',              -- org / hackathon name
  certificate_url text not null,
  certificate_date date not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  used_at timestamptz,                          -- set when it carries an application; one-time use
  created_at timestamptz not null default now()
);
create index if not exists ip_exceptions_email_idx on public.ip_exceptions (lower(email));

-- ---------- Selection cycles (every 45 days) ---------------------------
-- Each cycle links to the Web-Evaluator projects used as its tests.
create table if not exists public.ip_cycles (
  id uuid primary key default gen_random_uuid(),
  name text not null,                           -- e.g. "Cycle 1 - Jan 2027"
  apply_until timestamptz not null,
  test_starts_at timestamptz not null,
  test_ends_at timestamptz not null,
  webdev_project_id uuid references public.projects(id) on delete set null,
  agentic_project_id uuid references public.projects(id) on delete set null,
  status text not null default 'open' check (status in ('open','testing','interviewing','closed')),
  created_at timestamptz not null default now()
);

-- ---------- Applications to the selection process ----------------------
create table if not exists public.ip_applications (
  id uuid primary key default gen_random_uuid(),
  cycle_id uuid not null references public.ip_cycles(id) on delete cascade,
  email text not null,
  stage text not null default 'applied' check (stage in (
    'applied','test','interview','pool','placed','failed','withdrawn','expired')),
  exception_id uuid references public.ip_exceptions(id) on delete set null,
  eligibility jsonb not null default '{}'::jsonb, -- snapshot of the check at apply time
  resume_url text not null default '',
  webdev_project_repo text not null default '',
  webdev_project_live text not null default '',
  agentic_project_repo text not null default '',
  agentic_project_live text not null default '',
  -- Test results, % (pulled from Web-Evaluator or entered by an admin)
  webdev_score numeric, webdev_dsa_score numeric,
  agentic_score numeric, agentic_dsa_score numeric,
  -- Interview results, % per part
  interview jsonb not null default '{}'::jsonb,  -- {webdev:{project,resume,communication}, agentic:{...}}
  pool_from date,
  pool_until date,                               -- pool_from + 6 months
  failed_at date,                                -- drives the 2-month retake gap
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists ip_applications_cycle_email_uniq
  on public.ip_applications (cycle_id, lower(email));
create index if not exists ip_applications_email_idx on public.ip_applications (lower(email));

-- ---------- Internship positions ----------------------------------------
create table if not exists public.ip_positions (
  id uuid primary key default gen_random_uuid(),
  company text not null,
  role text not null,
  description text not null default '',
  location text not null default '',
  stipend text not null default '',
  apply_by date,
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

-- Pool students applying to a specific position
create table if not exists public.ip_position_applications (
  id uuid primary key default gen_random_uuid(),
  position_id uuid not null references public.ip_positions(id) on delete cascade,
  email text not null,
  status text not null default 'applied' check (status in ('applied','shortlisted','offered','accepted','rejected','withdrawn')),
  created_at timestamptz not null default now()
);
create unique index if not exists ip_position_applications_uniq
  on public.ip_position_applications (position_id, lower(email));

-- ---------- Colleges ------------------------------------------------------
-- Same campus names as Web-Evaluator: 'Hi-Tech', 'RGIB', 'JU'.
--   * a student's college: the import sheet, else their Web-Evaluator profile, else the roster
--   * a cycle belongs to one college
--   * a position lists the colleges it is open to (empty = all)
alter table public.ip_student_records add column if not exists campus text
  check (campus in ('Hi-Tech','RGIB','JU'));
alter table public.ip_cycles add column if not exists campus text
  check (campus in ('Hi-Tech','RGIB','JU'));
alter table public.ip_positions add column if not exists campuses text[] not null default '{}';
-- Batch / branch / semester come from the same import sheet
alter table public.ip_student_records add column if not exists batch text;          -- e.g. "2023-27"
alter table public.ip_student_records add column if not exists branch text;
alter table public.ip_student_records add column if not exists semester int;

-- ---------- Portal admins (3 levels) ---------------------------------------
-- Web-Evaluator admins (profiles.role = 'admin') get NO portal access by
-- themselves. Every portal admin is a row here:
--   special  - every college; manages the other admins (campus is null)
--   approved - one or more colleges; may also edit the hiring pipeline (drives, rounds, results)
--   college  - one or more colleges; records, approvals, readiness, assessments; pipeline is view-only
-- An admin's colleges are in the campuses column; campus is kept as the first of
-- them for older app versions (a trigger keeps the two in step).
-- The first special admin is added once in the SQL editor (see README).
create table if not exists public.ip_campus_admins (
  email text primary key,                       -- lowercased; can be added before they sign up
  campus text check (campus in ('Hi-Tech','RGIB','JU')),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.ip_campus_admins add column if not exists role text not null default 'college';
alter table public.ip_campus_admins alter column campus drop not null;
alter table public.ip_campus_admins drop constraint if exists ip_campus_admins_role_check;
alter table public.ip_campus_admins add constraint ip_campus_admins_role_check
  check (role in ('special','approved','college') and (role = 'special' or campus is not null));

-- Several colleges per admin. Added, never replacing: every existing admin's
-- one college is copied into the list, so nobody gains or loses access.
alter table public.ip_campus_admins add column if not exists campuses text[] not null default '{}';
create or replace function public.ip_campus_admins_sync() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.role = 'special' then
    new.campuses := '{}'; new.campus := null;
  else
    if coalesce(cardinality(new.campuses), 0) = 0 and new.campus is not null then
      new.campuses := array[new.campus];        -- written by an older app or by hand
    end if;
    new.campuses := array(select distinct c from unnest(new.campuses) c order by c);
    new.campus := new.campuses[1];
  end if;
  return new;
end; $$;
drop trigger if exists ip_campus_admins_sync on public.ip_campus_admins;
create trigger ip_campus_admins_sync before insert or update on public.ip_campus_admins
  for each row execute function public.ip_campus_admins_sync();
update public.ip_campus_admins set campuses = array[campus]
  where role <> 'special' and campus is not null and cardinality(campuses) = 0;
alter table public.ip_campus_admins drop constraint if exists ip_campus_admins_campuses_check;
alter table public.ip_campus_admins add constraint ip_campus_admins_campuses_check
  check (campuses <@ array['Hi-Tech','RGIB','JU']::text[] and (role = 'special' or cardinality(campuses) > 0));

-- Portal role of the signed-in user (null = not a portal admin)
create or replace function public.ip_admin_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.ip_campus_admins where lower(email) = public.current_email();
$$;

create or replace function public.ip_is_special() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.ip_admin_role() = 'special', false);
$$;

-- Special and approved admins may delete student data; college admins may not.
-- (Which students is still decided by each table's own policy: approved admins
-- only reach students of their colleges.)
create or replace function public.ip_can_delete_student_data() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.ip_admin_role() in ('special', 'approved'), false);
$$;

-- Colleges of the signed-in approved/college admin ('{}' for special admins and students)
create or replace function public.ip_admin_campuses() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select campuses from public.ip_campus_admins
                   where lower(email) = public.current_email() and role <> 'special'), '{}');
$$;

-- First of those colleges. Only for older app versions (ip_whoami's admin_campus);
-- access rules use ip_admin_campuses().
create or replace function public.ip_admin_campus() returns text
language sql stable security definer set search_path = public as $$
  select (public.ip_admin_campuses())[1];
$$;

-- Can the signed-in user manage this college? Special admins: any college.
create or replace function public.ip_can_manage(p_campus text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ip_is_special() or (p_campus is not null and p_campus = any(public.ip_admin_campuses()));
$$;

-- Can the signed-in user edit the hiring pipeline for this college?
-- Special admins: any college. Approved admins: their colleges. College admins: never.
create or replace function public.ip_can_edit_pipeline(p_campus text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.ip_is_special()
      or (public.ip_admin_role() = 'approved' and p_campus is not null and p_campus = any(public.ip_admin_campuses()));
$$;

create or replace function public.ip_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.ip_is_special() or cardinality(public.ip_admin_campuses()) > 0;
$$;

-- A student's college: import sheet, else Web-Evaluator profile, else roster.
-- Answers only the student themself, special admins and admins of that college
-- (null otherwise), so it can't be called to look up anyone's college.
create or replace function public.ip_student_campus(p_email text) returns text
language sql stable security definer set search_path = public as $$
  select case when lower(p_email) = public.current_email() or public.ip_is_special()
                or s.campus = any(public.ip_admin_campuses())
              then s.campus end
  from (select coalesce(
    (select campus from public.ip_student_records where lower(email) = lower(p_email)),
    (select campus from public.profiles where lower(email) = lower(p_email)),
    (select campus from public.student_roster where lower(email) = lower(p_email))) as campus) s;
$$;

create or replace function public.ip_my_campus() returns text
language sql stable security definer set search_path = public as $$
  select public.ip_student_campus(public.current_email());
$$;

-- Who am I in the portal? Used by the app to pick admin views.
create or replace function public.ip_whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('super', public.ip_is_special(), 'role', public.ip_admin_role(),
                           'admin_campus', public.ip_admin_campus(), 'admin_campuses', public.ip_admin_campuses(),
                           'campus', public.ip_my_campus());
$$;

-- ---------- Helper: is this student currently in the pool? ---------------
-- Answers only the student themself and admins of their college.
create or replace function public.ip_in_pool(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select (lower(p_email) = public.current_email() or public.ip_can_manage(public.ip_student_campus(p_email)))
     and exists (
    select 1 from public.ip_applications
    where lower(email) = lower(p_email) and stage = 'pool' and pool_until >= current_date
  );
$$;

-- Is this a file in the signed-in user's own folder of the ip-resumes bucket?
-- Students' uploads are stored under "<user id>/..."; anything else (another
-- student's file, an outside URL, "..") is refused.
create or replace function public.ip_own_path(p_path text) returns boolean
language sql stable as $$
  select auth.uid() is not null and split_part(coalesce(p_path, ''), '/', 1) = auth.uid()::text
     and strpos(p_path, '..') = 0;
$$;

-- Accepting an offer takes the student out of the pool (policy §7).
create or replace function public.ip_on_offer_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'accepted' and (old.status is distinct from 'accepted') then
    update public.ip_applications set stage = 'placed', updated_at = now()
    where lower(email) = lower(new.email) and stage = 'pool';
  end if;
  return new;
end; $$;
drop trigger if exists ip_offer_accepted on public.ip_position_applications;
create trigger ip_offer_accepted after update on public.ip_position_applications
  for each row execute function public.ip_on_offer_accepted();

-- ---------- Row Level Security -------------------------------------------
alter table public.ip_student_records       enable row level security;
alter table public.ip_exceptions            enable row level security;
alter table public.ip_cycles                enable row level security;
alter table public.ip_applications          enable row level security;
alter table public.ip_positions             enable row level security;
alter table public.ip_position_applications enable row level security;

-- Staff: super admins everything; college admins only their college
drop policy if exists ip_records_admin on public.ip_student_records;
create policy ip_records_admin on public.ip_student_records for all
  using (public.ip_can_manage(coalesce(campus, public.ip_student_campus(email))))
  with check (public.ip_can_manage(coalesce(campus, public.ip_student_campus(email))));
drop policy if exists ip_exceptions_admin on public.ip_exceptions;
create policy ip_exceptions_admin on public.ip_exceptions for all
  using (public.ip_can_manage(public.ip_student_campus(email)))
  with check (public.ip_can_manage(public.ip_student_campus(email)));
drop policy if exists ip_cycles_admin on public.ip_cycles;
create policy ip_cycles_admin on public.ip_cycles for all
  using (public.ip_can_manage(campus)) with check (public.ip_can_manage(campus));
drop policy if exists ip_applications_admin on public.ip_applications;
create policy ip_applications_admin on public.ip_applications for all
  using (public.ip_can_manage((select c.campus from public.ip_cycles c where c.id = cycle_id)))
  with check (public.ip_can_manage((select c.campus from public.ip_cycles c where c.id = cycle_id)));
-- Positions (company drives) are hiring pipeline: special admins edit any;
-- an approved admin edits drives open only to colleges they manage (one or several,
-- never "every college"). College admins only read.
drop policy if exists ip_positions_admin on public.ip_positions;
create policy ip_positions_admin on public.ip_positions for all
  using (public.ip_is_special() or (public.ip_admin_role() = 'approved' and cardinality(campuses) > 0 and campuses <@ public.ip_admin_campuses()))
  with check (public.ip_is_special() or (public.ip_admin_role() = 'approved' and cardinality(campuses) > 0 and campuses <@ public.ip_admin_campuses()));
drop policy if exists ip_positions_staff_read on public.ip_positions;
create policy ip_positions_staff_read on public.ip_positions for select
  using (cardinality(public.ip_admin_campuses()) > 0 and (campuses = '{}' or campuses && public.ip_admin_campuses()));
-- Position applicants: every admin of the student's college reads; only pipeline editors change
drop policy if exists ip_pos_apps_admin on public.ip_position_applications;
create policy ip_pos_apps_admin on public.ip_position_applications for all
  using (public.ip_can_edit_pipeline(public.ip_student_campus(email)))
  with check (public.ip_can_edit_pipeline(public.ip_student_campus(email)));
drop policy if exists ip_pos_apps_staff_read on public.ip_position_applications;
create policy ip_pos_apps_staff_read on public.ip_position_applications for select
  using (public.ip_can_manage(public.ip_student_campus(email)));
-- Admins list: special admins manage it; every admin can see their own row
alter table public.ip_campus_admins enable row level security;
drop policy if exists ip_campus_admins_super on public.ip_campus_admins;
create policy ip_campus_admins_super on public.ip_campus_admins for all
  using (public.ip_is_special()) with check (public.ip_is_special());
drop policy if exists ip_campus_admins_self on public.ip_campus_admins;
create policy ip_campus_admins_self on public.ip_campus_admins for select
  using (lower(email) = public.current_email());

-- Students: read their own record
drop policy if exists ip_records_self on public.ip_student_records;
create policy ip_records_self on public.ip_student_records for select using (lower(email) = public.current_email());

-- Students: read + submit their own exception claims (status stays pending)
drop policy if exists ip_exceptions_self_read on public.ip_exceptions;
create policy ip_exceptions_self_read on public.ip_exceptions for select using (lower(email) = public.current_email());
drop policy if exists ip_exceptions_self_insert on public.ip_exceptions;
create policy ip_exceptions_self_insert on public.ip_exceptions for insert with check (
  lower(email) = public.current_email() and status = 'pending' and used_at is null and reviewed_by is null
  and certificate_url ~* '^https?://'
);

-- Everyone signed in: read cycles and open positions
-- (ip_positions_read is tightened again under "Drive details" below.)
drop policy if exists ip_cycles_read on public.ip_cycles;
create policy ip_cycles_read on public.ip_cycles for select
  using (auth.uid() is not null and campus = public.ip_my_campus());
drop policy if exists ip_positions_read on public.ip_positions;
create policy ip_positions_read on public.ip_positions for select
  using (auth.uid() is not null and status = 'open'
         and (campuses = '{}' or public.ip_my_campus() = any(campuses)));

-- Students: read own applications. Applying goes through ip_apply() below,
-- which re-checks eligibility on the server, so there is no direct insert.
drop policy if exists ip_applications_self_read on public.ip_applications;
create policy ip_applications_self_read on public.ip_applications for select using (lower(email) = public.current_email());

-- Students: read own position applications; apply only while in the pool
drop policy if exists ip_pos_apps_self_read on public.ip_position_applications;
create policy ip_pos_apps_self_read on public.ip_position_applications for select using (lower(email) = public.current_email());
-- (Students applying to a drive: ip_pos_apps_self_insert, in "Hiring pipeline" below.)

-- ---------- Apply to a cycle (server-side eligibility check) -------------
-- Mirrors src/lib/eligibility.ts. Thresholds live here and in
-- src/lib/policy.ts; change both together.
create or replace function public.ip_apply(
  p_cycle uuid,
  p_resume_url text,
  p_webdev_repo text, p_webdev_live text,
  p_agentic_repo text, p_agentic_live text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me text := public.current_email();
  c public.ip_cycles%rowtype;
  r public.ip_student_records%rowtype;
  ex public.ip_exceptions%rowtype;
  reasons text[] := '{}';
  form_ok boolean;
  new_id uuid;
begin
  if me is null then raise exception 'Not signed in'; end if;
  if coalesce(p_resume_url, '') <> '' and not public.ip_own_path(p_resume_url) then
    raise exception 'Upload your resume again: it must be a file you uploaded';
  end if;
  if exists (select 1 from unnest(array[p_webdev_repo, p_webdev_live, p_agentic_repo, p_agentic_live]) u(link)
             where coalesce(u.link, '') <> '' and u.link !~* '^https?://') then
    raise exception 'Project links must start with http:// or https://';
  end if;
  select * into c from public.ip_cycles where id = p_cycle;
  if not found or c.status <> 'open' or now() > c.apply_until then
    raise exception 'This cycle is not open for applications';
  end if;

  select * into r from public.ip_student_records where lower(email) = me;
  if not found then raise exception 'No academic record found for %. Ask the Program Committee to add you.', me; end if;

  if c.campus is null or c.campus is distinct from public.ip_student_campus(me) then
    raise exception 'This cycle is for another college';
  end if;

  -- §2 second year and above (applies even with an exception)
  if coalesce(r.year, 0) < 2 then raise exception 'Only second-year students and above can apply'; end if;

  -- Retake gap: 2 months after a failed attempt
  if exists (select 1 from public.ip_applications
             where lower(email) = me and stage = 'failed'
               and failed_at > current_date - interval '2 months') then
    raise exception 'Retake gap: you can apply again 2 months after your last failed attempt';
  end if;

  -- Already in the pool or mid-process
  if exists (select 1 from public.ip_applications
             where lower(email) = me and (stage in ('applied','test','interview')
                   or (stage = 'pool' and pool_until >= current_date))) then
    raise exception 'You already have an active application or pool place';
  end if;

  -- §3 form rules
  if r.last_cheating_date is not null and r.last_cheating_date > current_date - interval '3 months' then reasons := array_append(reasons, 'cheating case in last 3 months'::text); end if;
  if r.last_disciplinary_date is not null and r.last_disciplinary_date > current_date - interval '3 months' then reasons := array_append(reasons, 'disciplinary action in last 3 months'::text); end if;
  if coalesce(r.attendance_pct, 0) < 75 then reasons := array_append(reasons, 'attendance below 75%'::text); end if;
  if coalesce(r.cgpa, 0) < 8 then reasons := array_append(reasons, 'CGPA below 8'::text); end if;
  if coalesce(r.backlogs, 0) > 0 then reasons := array_append(reasons, 'backlog in UT'::text); end if;
  form_ok := coalesce(array_length(reasons, 1), 0) = 0;

  -- §4 exception: approved, unused, certificate within 6 months
  if not form_ok then
    select * into ex from public.ip_exceptions
      where lower(email) = me and status = 'approved' and used_at is null
        and certificate_date >= current_date - interval '6 months'
      order by certificate_date desc limit 1;
    if not found then
      raise exception 'Not eligible: %', array_to_string(reasons, ', ');
    end if;
  end if;

  insert into public.ip_applications (cycle_id, email, exception_id, eligibility, resume_url,
    webdev_project_repo, webdev_project_live, agentic_project_repo, agentic_project_live)
  values (p_cycle, me, case when form_ok then null else ex.id end,
    jsonb_build_object('form_ok', form_ok, 'reasons', to_jsonb(reasons), 'checked_at', now()),
    coalesce(p_resume_url, ''), coalesce(p_webdev_repo, ''), coalesce(p_webdev_live, ''),
    coalesce(p_agentic_repo, ''), coalesce(p_agentic_live, ''))
  returning id into new_id;

  if not form_ok then
    update public.ip_exceptions set used_at = now() where id = ex.id;
  end if;
  return new_id;
end; $$;
grant execute on function public.ip_apply(uuid, text, text, text, text, text) to authenticated;

-- ---------- Web-Evaluator bridge ------------------------------------------
-- Portal staff (including college admins, who are not Web-Evaluator admins)
-- reach Web-Evaluator only through these three functions.

-- Projects that can be linked as tests
create or replace function public.ip_list_projects()
returns table (id uuid, title text, project_type text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.ip_is_staff() then raise exception 'Not allowed'; end if;
  return query select p.id, p.title, p.project_type from public.projects p order by p.created_at desc;
end; $$;

-- INSERT-ONLY: creates missing assignments for students at the test stage.
-- Existing assignments, drafts, submissions and grades are never touched.
create or replace function public.ip_push_assignments(p_cycle uuid) returns json
language plpgsql security definer set search_path = public as $$
declare
  c public.ip_cycles%rowtype;
  total int := 0;
  made int := 0;
  n int;
  pid uuid;
begin
  select * into c from public.ip_cycles where id = p_cycle;
  if not found then raise exception 'Cycle not found'; end if;
  if not public.ip_can_manage(c.campus) then raise exception 'Not allowed for this college'; end if;
  if c.webdev_project_id is null and c.agentic_project_id is null then
    raise exception 'Link at least one Web-Evaluator project to this cycle first.';
  end if;
  foreach pid in array array_remove(array[c.webdev_project_id, c.agentic_project_id], null) loop
    insert into public.assignments (project_id, assignee_email, is_public, starts_at, ends_at, created_by)
    select pid, lower(a.email), false, c.test_starts_at, c.test_ends_at, auth.uid()
    from public.ip_applications a
    where a.cycle_id = p_cycle and a.stage = 'test'
      and not exists (select 1 from public.assignments x
                      where x.project_id = pid and lower(x.assignee_email) = lower(a.email));
    get diagnostics n = row_count;
    made := made + n;
    total := total + (select count(*) from public.ip_applications a where a.cycle_id = p_cycle and a.stage = 'test');
  end loop;
  return json_build_object('created', made, 'skipped', total - made);
end; $$;

-- Graded results for students at the test stage (read-only)
create or replace function public.ip_pull_scores(p_cycle uuid)
returns table (email text, kind text, total numeric, max_total numeric, scores jsonb)
language plpgsql stable security definer set search_path = public as $$
declare c public.ip_cycles%rowtype;
begin
  select * into c from public.ip_cycles where id = p_cycle;
  if not found then raise exception 'Cycle not found'; end if;
  if not public.ip_can_manage(c.campus) then raise exception 'Not allowed for this college'; end if;
  return query
    select lower(a.email), k.kind, e.total, e.max_total, e.scores
    from public.ip_applications a
    cross join lateral (values ('webdev', c.webdev_project_id), ('agentic', c.agentic_project_id)) as k(kind, pid)
    join public.assignments asg on asg.project_id = k.pid and lower(asg.assignee_email) = lower(a.email)
    join public.submissions sub on sub.assignment_id = asg.id
    join public.evaluations e on e.submission_id = sub.id
    where a.cycle_id = p_cycle and a.stage = 'test' and k.pid is not null;
end; $$;

-- ---------- Resume storage ------------------------------------------------
-- Private bucket; each student writes only under their own user-id folder.
do $storage$
begin
  insert into storage.buckets (id, name, public)
  values ('ip-resumes', 'ip-resumes', false)
  on conflict (id) do nothing;

  drop policy if exists ip_resumes_self_write on storage.objects;
  create policy ip_resumes_self_write on storage.objects for insert with check (
    bucket_id = 'ip-resumes' and (storage.foldername(name))[1] = auth.uid()::text
  );
  drop policy if exists ip_resumes_self_update on storage.objects;
  create policy ip_resumes_self_update on storage.objects for update using (
    bucket_id = 'ip-resumes' and (storage.foldername(name))[1] = auth.uid()::text
  );
  drop policy if exists ip_resumes_read on storage.objects;
  create policy ip_resumes_read on storage.objects for select using (
    bucket_id = 'ip-resumes' and ((storage.foldername(name))[1] = auth.uid()::text
      or public.ip_can_manage(public.ip_student_campus(
           (select pr.email from public.profiles pr where pr.id::text = (storage.foldername(name))[1]))))
  );
  drop policy if exists ip_resumes_delete on storage.objects;
  -- Students delete their own files; special admins any, approved admins their colleges'.
  create policy ip_resumes_delete on storage.objects for delete using (
    bucket_id = 'ip-resumes' and ((storage.foldername(name))[1] = auth.uid()::text
      or (public.ip_can_delete_student_data() and public.ip_can_manage(public.ip_student_campus(
           (select pr.email from public.profiles pr where pr.id::text = (storage.foldername(name))[1])))))
  );
exception when others then
  -- Tables above are kept; set up the bucket in the dashboard instead.
  raise warning 'Resume storage not set up (%): create a private bucket "ip-resumes" in Storage.', sqlerrm;
end
$storage$;

-- =====================================================================
-- Phase 1: placement profile, marks, documents, hiring pipeline,
-- readiness, skilling assessments, audit log
-- =====================================================================

-- ---------- Placement profile: personal info --------------------------------
-- Filled in by the student; an admin can verify and lock it. Only the student
-- and their college's admins can read it, and it is never in a company export
-- unless an admin ticks "include personal info" (which is audit-logged).
create table if not exists public.ip_student_profiles (
  email text primary key,                       -- lowercased
  gender text check (gender in ('male','female','other','prefer_not')),
  dob date,
  residence text check (residence in ('day_scholar','hostel')),
  mobile text not null default '',
  address text not null default '',
  parent_name text not null default '',
  parent_mobile text not null default '',
  linkedin text not null default '',
  github text not null default '',
  locked boolean not null default false,        -- verified by an admin; student can't edit
  verified_by uuid references public.profiles(id) on delete set null,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);

-- ---------- Marks: Class 10, Class 12, Sem 1-8 ------------------------------
-- Class 10/12: % entered by the student with a marksheet, approved by an admin.
-- Semesters: SGPA imported by admins (status 'approved' straight away).
create table if not exists public.ip_marks (
  email text not null,
  term text not null check (term in ('class10','class12','sem1','sem2','sem3','sem4','sem5','sem6','sem7','sem8')),
  score numeric,                                -- % for class 10/12, SGPA for semesters
  board text not null default '',               -- board / institute
  passing_year int,
  backlogs int not null default 0,
  proof_path text not null default '',          -- marksheet in the ip-resumes bucket
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (email, term)
);

-- ---------- Resume & recognised certificates (admin approval) --------------
create table if not exists public.ip_documents (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  kind text not null check (kind in ('resume','certificate')),
  title text not null default '',
  path text not null,                           -- ip-resumes bucket: <user id>/docs/...
  issued_on date,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text not null default '',
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ip_documents_email_idx on public.ip_documents (lower(email));

-- ---------- Hiring pipeline: drives, rounds, round results -----------------
-- A position is a company drive. hiring_status 'closed' = company closed hiring.
alter table public.ip_positions add column if not exists hiring_status text not null default 'active';
alter table public.ip_positions drop constraint if exists ip_positions_hiring_status_check;
alter table public.ip_positions add constraint ip_positions_hiring_status_check check (hiring_status in ('active','closed'));
alter table public.ip_positions add column if not exists pool_only boolean not null default true;  -- policy §7 default
alter table public.ip_positions add column if not exists min_cgpa numeric;
alter table public.ip_positions add column if not exists max_backlogs int;
alter table public.ip_positions add column if not exists batches text[] not null default '{}';     -- empty = any batch
alter table public.ip_positions add column if not exists stipend_amount numeric;                    -- ₹ / month, for analytics

create table if not exists public.ip_rounds (
  id uuid primary key default gen_random_uuid(),
  position_id uuid not null references public.ip_positions(id) on delete cascade,
  seq int not null,
  name text not null default '',
  kind text not null default 'other' check (kind in ('aptitude','coding','technical','group_discussion','hr','assignment','other')),
  scheduled_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists ip_rounds_position_idx on public.ip_rounds (position_id);

create table if not exists public.ip_round_results (
  round_id uuid not null references public.ip_rounds(id) on delete cascade,
  email text not null,
  result text not null default 'pending' check (result in ('pending','shortlisted','not_shortlisted','absent')),
  note text not null default '',
  updated_at timestamptz not null default now(),
  primary key (round_id, email)
);

-- Can the signed-in user edit this drive (and its rounds)?
create or replace function public.ip_can_edit_position(p_position uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select public.ip_is_special()
      or (public.ip_admin_role() = 'approved' and cardinality(p.campuses) > 0 and p.campuses <@ public.ip_admin_campuses())
    from public.ip_positions p where p.id = p_position), false);
$$;

-- Has the signed-in student applied to this drive? (keeps closed drives visible to them)
create or replace function public.ip_applied_to(p_position uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ip_position_applications
                 where position_id = p_position and lower(email) = public.current_email());
$$;

-- Can the signed-in student apply to this drive: 75% attendance and CGPA 8 for every drive
-- (same numbers as src/lib/policy.ts), plus the drive's own backlog and batch limits.
-- ip_positions.min_cgpa is no longer used.
create or replace function public.ip_meets_drive(p_position uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select coalesce(r.attendance_pct, 0) >= 75 and coalesce(r.cgpa, 0) >= 8
       and (p.max_backlogs is null or coalesce(r.backlogs, 0) <= p.max_backlogs)
       and (p.batches = '{}' or r.batch = any(p.batches))
    from public.ip_positions p, public.ip_student_records r
    where p.id = p_position and lower(r.email) = public.current_email()), false);
$$;

-- Students: apply to an open drive of their college. Pool-only drives need a
-- pool place (policy §7); other drives need the drive's criteria, unless the
-- student is in the talent pool. (Tightened again under "Drive details" below.)
drop policy if exists ip_pos_apps_self_insert on public.ip_position_applications;
create policy ip_pos_apps_self_insert on public.ip_position_applications for insert with check (
  lower(email) = public.current_email() and status = 'applied'
  and exists (select 1 from public.ip_positions p where p.id = position_id and p.status = 'open'
              and p.hiring_status = 'active'
              and (p.campuses = '{}' or public.ip_my_campus() = any(p.campuses))
              and (public.ip_in_pool(email) or (not p.pool_only and public.ip_meets_drive(p.id))))
);
drop policy if exists ip_positions_applied_read on public.ip_positions;
create policy ip_positions_applied_read on public.ip_positions for select using (public.ip_applied_to(id));

-- ---------- Placement readiness posts ---------------------------------------
create table if not exists public.ip_readiness_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'announcement' check (kind in ('course','criteria','announcement')),
  title text not null,
  body text not null default '',
  link text not null default '',
  campuses text[] not null default '{}',        -- empty = every college
  years int[] not null default '{}',            -- empty = every year
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create or replace function public.ip_my_year() returns int
language sql stable security definer set search_path = public as $$
  select year from public.ip_student_records where lower(email) = public.current_email();
$$;

-- ---------- Placement skilling assessments ----------------------------------
create table if not exists public.ip_assessments (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null default '',            -- Aptitude, DSA, Communication ...
  max_marks numeric not null default 100,
  held_on date,
  campus text not null check (campus in ('Hi-Tech','RGIB','JU')),
  batch text not null default '',               -- '' = every batch
  created_at timestamptz not null default now()
);
create table if not exists public.ip_assessment_scores (
  assessment_id uuid not null references public.ip_assessments(id) on delete cascade,
  email text not null,
  marks numeric,
  remarks text not null default '',
  updated_at timestamptz not null default now(),
  primary key (assessment_id, email)
);

-- ---------- Row level security for the tables above -------------------------
alter table public.ip_student_profiles  enable row level security;
alter table public.ip_marks             enable row level security;
alter table public.ip_documents         enable row level security;
alter table public.ip_rounds            enable row level security;
alter table public.ip_round_results     enable row level security;
alter table public.ip_readiness_posts   enable row level security;
alter table public.ip_assessments       enable row level security;
alter table public.ip_assessment_scores enable row level security;

-- Personal info: student (until locked) + their college's admins
drop policy if exists ip_sprof_admin on public.ip_student_profiles;
create policy ip_sprof_admin on public.ip_student_profiles for all
  using (public.ip_can_manage(public.ip_student_campus(email)))
  with check (public.ip_can_manage(public.ip_student_campus(email)));
drop policy if exists ip_sprof_self_read on public.ip_student_profiles;
create policy ip_sprof_self_read on public.ip_student_profiles for select using (lower(email) = public.current_email());
drop policy if exists ip_sprof_self_insert on public.ip_student_profiles;
create policy ip_sprof_self_insert on public.ip_student_profiles for insert with check (
  lower(email) = public.current_email() and not locked and verified_by is null);
drop policy if exists ip_sprof_self_update on public.ip_student_profiles;
create policy ip_sprof_self_update on public.ip_student_profiles for update
  using (lower(email) = public.current_email() and not locked)
  with check (lower(email) = public.current_email() and not locked and verified_by is null);

-- Marks: students add/fix their own Class 10/12 until approved; admins everything
drop policy if exists ip_marks_admin on public.ip_marks;
create policy ip_marks_admin on public.ip_marks for all
  using (public.ip_can_manage(public.ip_student_campus(email)))
  with check (public.ip_can_manage(public.ip_student_campus(email)));
drop policy if exists ip_marks_self_read on public.ip_marks;
create policy ip_marks_self_read on public.ip_marks for select using (lower(email) = public.current_email());
drop policy if exists ip_marks_self_insert on public.ip_marks;
create policy ip_marks_self_insert on public.ip_marks for insert with check (
  lower(email) = public.current_email() and term in ('class10','class12') and status = 'pending' and reviewed_by is null
  and (proof_path = '' or public.ip_own_path(proof_path)));
drop policy if exists ip_marks_self_update on public.ip_marks;
create policy ip_marks_self_update on public.ip_marks for update
  using (lower(email) = public.current_email() and term in ('class10','class12') and status <> 'approved')
  with check (lower(email) = public.current_email() and term in ('class10','class12') and status = 'pending' and reviewed_by is null
              and (proof_path = '' or public.ip_own_path(proof_path)));

-- Documents: students upload (pending) and delete their unapproved ones; admins review
drop policy if exists ip_docs_admin on public.ip_documents;
create policy ip_docs_admin on public.ip_documents for all
  using (public.ip_can_manage(public.ip_student_campus(email)))
  with check (public.ip_can_manage(public.ip_student_campus(email)));
drop policy if exists ip_docs_self_read on public.ip_documents;
create policy ip_docs_self_read on public.ip_documents for select using (lower(email) = public.current_email());
drop policy if exists ip_docs_self_insert on public.ip_documents;
create policy ip_docs_self_insert on public.ip_documents for insert with check (
  lower(email) = public.current_email() and status = 'pending' and reviewed_by is null
  and public.ip_own_path(path));
drop policy if exists ip_docs_self_delete on public.ip_documents;
create policy ip_docs_self_delete on public.ip_documents for delete
  using (lower(email) = public.current_email() and status <> 'approved');

-- Rounds: anyone who can see the drive reads them; only pipeline editors change them
drop policy if exists ip_rounds_read on public.ip_rounds;
create policy ip_rounds_read on public.ip_rounds for select
  using (exists (select 1 from public.ip_positions p where p.id = position_id));
drop policy if exists ip_rounds_edit on public.ip_rounds;
create policy ip_rounds_edit on public.ip_rounds for all
  using (public.ip_can_edit_position(position_id)) with check (public.ip_can_edit_position(position_id));

-- Round results: student reads own; college admins read; pipeline editors change
drop policy if exists ip_rres_self_read on public.ip_round_results;
create policy ip_rres_self_read on public.ip_round_results for select using (lower(email) = public.current_email());
drop policy if exists ip_rres_staff_read on public.ip_round_results;
create policy ip_rres_staff_read on public.ip_round_results for select
  using (public.ip_can_manage(public.ip_student_campus(email)));
drop policy if exists ip_rres_edit on public.ip_round_results;
create policy ip_rres_edit on public.ip_round_results for all
  using (public.ip_can_edit_pipeline(public.ip_student_campus(email)))
  with check (public.ip_can_edit_pipeline(public.ip_student_campus(email)));

-- Readiness: any admin posts for their college; students read posts for their college + year
drop policy if exists ip_ready_admin on public.ip_readiness_posts;
create policy ip_ready_admin on public.ip_readiness_posts for all
  using (public.ip_is_special() or (cardinality(campuses) > 0 and campuses <@ public.ip_admin_campuses()))
  with check (public.ip_is_special() or (cardinality(campuses) > 0 and campuses <@ public.ip_admin_campuses()));
drop policy if exists ip_ready_read on public.ip_readiness_posts;
create policy ip_ready_read on public.ip_readiness_posts for select using (
  auth.uid() is not null
  and (campuses = '{}' or public.ip_my_campus() = any(campuses) or campuses && public.ip_admin_campuses())
  and (years = '{}' or public.ip_my_year() = any(years) or public.ip_is_staff()));

-- Assessments: college admins manage their college; students read their college's and own scores
drop policy if exists ip_assess_admin on public.ip_assessments;
create policy ip_assess_admin on public.ip_assessments for all
  using (public.ip_can_manage(campus)) with check (public.ip_can_manage(campus));
drop policy if exists ip_assess_read on public.ip_assessments;
create policy ip_assess_read on public.ip_assessments for select using (campus = public.ip_my_campus());
drop policy if exists ip_ascore_admin on public.ip_assessment_scores;
create policy ip_ascore_admin on public.ip_assessment_scores for all
  using (public.ip_can_manage((select a.campus from public.ip_assessments a where a.id = assessment_id)))
  with check (public.ip_can_manage((select a.campus from public.ip_assessments a where a.id = assessment_id)));
drop policy if exists ip_ascore_self_read on public.ip_assessment_scores;
create policy ip_ascore_self_read on public.ip_assessment_scores for select using (lower(email) = public.current_email());

-- ---------- HR call details (company leads) ---------------------------------
-- Companies the placement team is talking to. A lead can be for several colleges
-- (campuses) and / or one outside the portal (other_college). Admins of any of its
-- colleges read it; special admins and approved admins of its main college (campus) edit.
-- (HR contact columns are hr_*: the audit trigger reads "email" as a student.)
create table if not exists public.ip_hr_leads (
  id uuid primary key default gen_random_uuid(),
  campus text not null check (campus in ('Hi-Tech','RGIB','JU')),
  company text not null,
  hr_name text not null default '',
  hr_mobile text not null default '',
  hr_email text not null default '',
  address text not null default '',
  lead_source text not null default 'other' check (lead_source in
    ('linkedin','referral','cold_call','job_portal','email','website','alumni','walk_in','other')),
  technology text not null default '',
  coordinator text not null default '',
  lead_stage text not null default 'new' check (lead_stage in
    ('new','contacted','follow_up','interested','drive_scheduled','not_interested','closed')),
  lead_date date not null default current_date,
  next_follow_up date,
  remark text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ip_hr_leads_campus_idx on public.ip_hr_leads (campus, lead_date desc);
-- Later stages: JD received, profile screening, virtual / campus drive (only widens the list)
alter table public.ip_hr_leads drop constraint if exists ip_hr_leads_lead_stage_check;
alter table public.ip_hr_leads add constraint ip_hr_leads_lead_stage_check check (lead_stage in
  ('new','contacted','follow_up','interested','jd_received','profile_screening','virtual_drive','campus_drive','drive_scheduled','not_interested','closed'));
-- Designation of the main contact
alter table public.ip_hr_leads add column if not exists hr_designation text not null default '';
-- More contact people at the same company, after the main one in hr_name / hr_mobile /
-- hr_email: [{"name", "designation", "mobile", "email"}, ...]
alter table public.ip_hr_leads add column if not exists contacts jsonb not null default '[]'::jsonb;
alter table public.ip_hr_leads drop constraint if exists ip_hr_leads_contacts_check;
alter table public.ip_hr_leads add constraint ip_hr_leads_contacts_check
  check (jsonb_typeof(contacts) = 'array' and jsonb_array_length(contacts) <= 20);
-- A lead can be for several colleges (campus stays the main one, which decides who edits)
-- and has a work mode: onsite, hybrid or remote.
alter table public.ip_hr_leads add column if not exists campuses text[] not null default '{}';
-- Fill the list from the main college where it is empty, or where an older version of
-- the site changed the main college without knowing about the list.
update public.ip_hr_leads set campuses = array[campus] where campus is not null and not (campus = any(campuses));
-- "Others": a college that is not in the portal, as typed. A lead for only such a
-- college has no main college (campus is null), so only special admins see it.
alter table public.ip_hr_leads add column if not exists other_college text not null default '';
alter table public.ip_hr_leads alter column campus drop not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ip_hr_leads_college_check') then
    alter table public.ip_hr_leads add constraint ip_hr_leads_college_check check (campus is not null or btrim(other_college) <> '');
  end if;
  if not exists (select 1 from pg_constraint where conname = 'ip_hr_leads_campuses_check') then
    alter table public.ip_hr_leads add constraint ip_hr_leads_campuses_check check (campuses <@ array['Hi-Tech','RGIB','JU']);
  end if;
end $$;
-- The main college is always in the list, also when an older page saves only campus.
create or replace function public.ip_hr_lead_colleges() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.campus is distinct from old.campus and new.campuses = old.campuses then
    new.campuses := array_remove(new.campuses, old.campus);
  end if;
  if new.campus is not null and not (new.campus = any(new.campuses)) then
    new.campuses := array_prepend(new.campus, new.campuses);
  end if;
  return new;
end; $$;
drop trigger if exists ip_hr_lead_colleges_trg on public.ip_hr_leads;
create trigger ip_hr_lead_colleges_trg before insert or update on public.ip_hr_leads
  for each row execute function public.ip_hr_lead_colleges();
alter table public.ip_hr_leads add column if not exists work_mode text not null default '';
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ip_hr_leads_work_mode_check') then
    alter table public.ip_hr_leads add constraint ip_hr_leads_work_mode_check check (work_mode in ('','onsite','hybrid','remote'));
  end if;
end $$;
alter table public.ip_hr_leads enable row level security;
drop policy if exists ip_hr_leads_read on public.ip_hr_leads;
create policy ip_hr_leads_read on public.ip_hr_leads for select
  using (public.ip_can_manage(campus) or campuses && public.ip_admin_campuses());
drop policy if exists ip_hr_leads_edit on public.ip_hr_leads;
create policy ip_hr_leads_edit on public.ip_hr_leads for all
  using (public.ip_can_edit_pipeline(campus)) with check (public.ip_can_edit_pipeline(campus));

-- ---------- Drive details --------------------------------------------------
-- Columns students may see (they read open drives) ...
alter table public.ip_positions add column if not exists hr_lead_id uuid references public.ip_hr_leads(id) on delete set null;
alter table public.ip_positions add column if not exists interview_date date;
alter table public.ip_positions add column if not exists technology text not null default '';
alter table public.ip_positions add column if not exists openings int;
alter table public.ip_positions add column if not exists experience text not null default '';
alter table public.ip_positions add column if not exists qualification text not null default '';
alter table public.ip_positions add column if not exists mode text not null default 'campus';
alter table public.ip_positions drop constraint if exists ip_positions_mode_check;
alter table public.ip_positions add constraint ip_positions_mode_check check (mode in ('campus','virtual','off_campus'));
alter table public.ip_positions add column if not exists drive_stage text not null default 'planned';
alter table public.ip_positions drop constraint if exists ip_positions_drive_stage_check;
alter table public.ip_positions add constraint ip_positions_drive_stage_check
  check (drive_stage in ('planned','scheduled','ongoing','completed','cancelled'));
alter table public.ip_positions add column if not exists coordinator text not null default '';

-- Students: a cancelled or completed drive is no longer open (students who applied
-- still see it through ip_positions_applied_read), and nobody can apply after the
-- apply-by date or to such a drive. These replace the two policies defined earlier,
-- which can't name drive_stage because that column is added just above.
drop policy if exists ip_positions_read on public.ip_positions;
create policy ip_positions_read on public.ip_positions for select
  using (auth.uid() is not null and status = 'open' and drive_stage not in ('cancelled','completed')
         and (campuses = '{}' or public.ip_my_campus() = any(campuses)));
drop policy if exists ip_pos_apps_self_insert on public.ip_position_applications;
create policy ip_pos_apps_self_insert on public.ip_position_applications for insert with check (
  lower(email) = public.current_email() and status = 'applied'
  and exists (select 1 from public.ip_positions p where p.id = position_id and p.status = 'open'
              and p.hiring_status = 'active'
              and p.drive_stage not in ('cancelled','completed')
              and (p.apply_by is null or p.apply_by >= current_date)
              and (p.campuses = '{}' or public.ip_my_campus() = any(p.campuses))
              and (public.ip_in_pool(email) or (not p.pool_only and public.ip_meets_drive(p.id))))
);

-- ... and staff-only notes on a drive, kept in their own table so students never read them.
create table if not exists public.ip_position_notes (
  position_id uuid primary key references public.ip_positions(id) on delete cascade,
  company_rating text not null default '' check (company_rating in ('','good','average','poor')),
  video_testimonial boolean not null default false,
  feedback text not null default '',
  note text not null default '',
  updated_at timestamptz not null default now()
);
alter table public.ip_position_notes enable row level security;
drop policy if exists ip_pos_notes_read on public.ip_position_notes;
create policy ip_pos_notes_read on public.ip_position_notes for select
  using (public.ip_is_staff() and exists (select 1 from public.ip_positions p where p.id = position_id));
drop policy if exists ip_pos_notes_edit on public.ip_position_notes;
create policy ip_pos_notes_edit on public.ip_position_notes for all
  using (public.ip_can_edit_position(position_id)) with check (public.ip_can_edit_position(position_id));

-- ---------- Audit log -------------------------------------------------------
-- Every admin change to the pipeline and to approvals is recorded here by a
-- trigger. Nobody can edit or delete rows (no write policies); special admins
-- see every college, other admins see their own college.
create table if not exists public.ip_audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor_email text,
  action text not null,                         -- insert / update / delete / export
  entity text not null,                         -- table name without ip_
  entity_id text,
  campus text,
  student_email text,
  changes jsonb not null default '{}'::jsonb    -- update: {field: {from, to}}; insert/delete: the row
);
create index if not exists ip_audit_at_idx on public.ip_audit_log (at desc);
alter table public.ip_audit_log enable row level security;
drop policy if exists ip_audit_read on public.ip_audit_log;
create policy ip_audit_read on public.ip_audit_log for select
  using (public.ip_is_special()
         or (campus is not null and string_to_array(campus, ',') <@ public.ip_admin_campuses()));

create or replace function public.ip_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  r jsonb := coalesce(n, o);
  diff jsonb;
  stu text := r->>'email';
  cmp text;
  ent text := substr(tg_table_name, 4);
begin
  -- Only admin actions are audited (students editing their own rows are not)
  if not public.ip_is_staff() then return null; end if;

  if tg_op = 'UPDATE' then
    select coalesce(jsonb_object_agg(k.key, jsonb_build_object('from', o->k.key, 'to', k.value)), '{}'::jsonb)
      into diff
      from jsonb_each(n) k
      where k.key not in ('updated_at') and (o->k.key) is distinct from k.value;
    if diff = '{}'::jsonb then return null; end if;
  else
    diff := r;
  end if;

  if ent = 'campus_admins' then
    stu := null;                                -- the email is an admin's, not a student's
    cmp := coalesce(nullif(array_to_string(array(select jsonb_array_elements_text(coalesce(r->'campuses', '[]'::jsonb))), ','), ''), r->>'campus');
  elsif stu is not null then
    cmp := public.ip_student_campus(stu);
  elsif r ? 'campus' then
    cmp := r->>'campus';
  elsif r ? 'campuses' then
    cmp := nullif(array_to_string(array(select jsonb_array_elements_text(r->'campuses')), ','), '');
  elsif r ? 'position_id' then
    select nullif(array_to_string(p.campuses, ','), '') into cmp from public.ip_positions p where p.id = (r->>'position_id')::uuid;
  elsif r ? 'cycle_id' then
    select c.campus into cmp from public.ip_cycles c where c.id = (r->>'cycle_id')::uuid;
  end if;
  -- Round results carry the student; drives open to several colleges are visible to special admins only
  insert into public.ip_audit_log (actor_email, action, entity, entity_id, campus, student_email, changes)
  values (public.current_email(), lower(tg_op), ent,
          coalesce(r->>'id', r->>'round_id', r->>'assessment_id', r->>'position_id', r->>'email'), cmp, stu, diff);
  return null;
end; $$;

do $audit$
declare t text;
begin
  foreach t in array array['ip_positions','ip_rounds','ip_round_results','ip_position_applications',
                           'ip_applications','ip_exceptions','ip_documents','ip_marks',
                           'ip_student_profiles','ip_campus_admins','ip_assessment_scores',
                           'ip_hr_leads','ip_position_notes'] loop
    execute format('drop trigger if exists ip_audit_trg on public.%I', t);
    execute format('create trigger ip_audit_trg after insert or update or delete on public.%I
                    for each row execute function public.ip_audit()', t);
  end loop;
end
$audit$;

-- Exports are logged too, noting whether personal info was included
create or replace function public.ip_log_export(p_entity text, p_entity_id text, p_summary text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.ip_is_staff() then raise exception 'Not allowed'; end if;
  insert into public.ip_audit_log (actor_email, action, entity, entity_id, campus, changes)
  values (public.current_email(), 'export', p_entity, p_entity_id,
          coalesce(nullif(array_to_string(public.ip_admin_campuses(), ','), ''), (select nullif(array_to_string(p.campuses, ','), '')
                                               from public.ip_positions p where p.id::text = p_entity_id)),
          jsonb_build_object('summary', p_summary));
end; $$;

-- ---------- HR lead communication log ---------------------------------------
-- One row per call, email, message or meeting with a company. Whoever can read the
-- lead reads its log; whoever can edit the lead adds to it. Entries can't be changed;
-- the author or a special admin can delete one (the deletion is audited).
create table if not exists public.ip_lead_logs (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.ip_hr_leads(id) on delete cascade,
  kind text not null check (kind in ('call','email','whatsapp','linkedin','meeting','note')),
  outcome text not null default '' check (outcome in ('','connected','no_answer','busy','call_back','wrong_number')),
  contact text not null default '',               -- who they spoke to
  note text not null default '',
  happened_at timestamptz not null default now(),
  created_by uuid not null default auth.uid(),
  by_name text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists ip_lead_logs_lead_idx on public.ip_lead_logs (lead_id, happened_at desc);
alter table public.ip_lead_logs enable row level security;
-- The lead's own rules apply inside "exists", so a log is as visible as its lead
drop policy if exists ip_lead_logs_read on public.ip_lead_logs;
create policy ip_lead_logs_read on public.ip_lead_logs for select
  using (exists (select 1 from public.ip_hr_leads l where l.id = lead_id));
drop policy if exists ip_lead_logs_add on public.ip_lead_logs;
create policy ip_lead_logs_add on public.ip_lead_logs for insert
  with check (created_by = auth.uid()
    and exists (select 1 from public.ip_hr_leads l where l.id = lead_id and public.ip_can_edit_pipeline(l.campus)));
drop policy if exists ip_lead_logs_delete on public.ip_lead_logs;
create policy ip_lead_logs_delete on public.ip_lead_logs for delete
  using (public.ip_is_special() or (created_by = auth.uid()
    and exists (select 1 from public.ip_hr_leads l where l.id = lead_id and public.ip_can_edit_pipeline(l.campus))));
revoke all on public.ip_lead_logs from anon, authenticated;
grant select, insert, delete on public.ip_lead_logs to authenticated;
drop trigger if exists ip_audit_trg on public.ip_lead_logs;
create trigger ip_audit_trg after delete on public.ip_lead_logs
  for each row execute function public.ip_audit();

-- Adds a log entry and sets the lead's stage / next follow-up together, or neither.
-- Runs with the caller's rights, so the rules above decide who may use it.
-- p_stage null = leave the stage; p_set_next false = leave the follow-up date.
create or replace function public.ip_log_lead(
  p_lead uuid, p_kind text, p_outcome text, p_contact text, p_note text, p_at timestamptz,
  p_stage text, p_set_next boolean, p_next date
) returns uuid
language plpgsql security invoker set search_path = public as $$
declare
  new_id uuid;
begin
  if p_at > now() + interval '10 minutes' then raise exception 'The date and time can''t be in the future'; end if;
  if btrim(coalesce(p_note, '')) = '' and coalesce(p_outcome, '') = '' then raise exception 'Write what was discussed'; end if;
  update public.ip_hr_leads set
    lead_stage = coalesce(p_stage, lead_stage),
    next_follow_up = case when p_set_next then p_next else next_follow_up end,
    updated_at = now()
  where id = p_lead;
  if not found then raise exception 'You can''t change this lead'; end if;
  insert into public.ip_lead_logs (lead_id, kind, outcome, contact, note, happened_at, created_by, by_name)
  values (p_lead, p_kind, coalesce(p_outcome, ''), btrim(coalesce(p_contact, '')), btrim(coalesce(p_note, '')), coalesce(p_at, now()), auth.uid(),
    coalesce((select nullif(btrim(p.full_name), '') from public.profiles p where p.id = auth.uid()), public.current_email(), ''))
  returning id into new_id;
  return new_id;
end; $$;
revoke execute on function public.ip_log_lead(uuid, text, text, text, text, timestamptz, text, boolean, date) from public, anon;
grant execute on function public.ip_log_lead(uuid, text, text, text, text, timestamptz, text, boolean, date) to authenticated;

-- ---------- API access ------------------------------------------------------
-- Newer Supabase projects don't expose new tables to the Data API
-- automatically. Grant the signed-in role explicitly (RLS above still decides
-- which rows each user sees), then tell the API to reload its schema cache.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.ip_student_records, public.ip_exceptions, public.ip_cycles,
  public.ip_applications, public.ip_positions, public.ip_position_applications,
  public.ip_campus_admins,
  public.ip_student_profiles, public.ip_marks, public.ip_documents,
  public.ip_rounds, public.ip_round_results, public.ip_readiness_posts,
  public.ip_assessments, public.ip_assessment_scores,
  public.ip_hr_leads, public.ip_position_notes
  to authenticated;
grant select on public.ip_audit_log to authenticated;   -- written only by triggers / ip_log_export
-- ---------- Deleting student data: special and approved admins --------------
-- College admins keep every other power (view, add, update) in their colleges,
-- but only special and approved admins can delete a student's data. Restrictive
-- policies are ANDed with the permissive ones above, so they only take rights away.
-- A student's own email still passes, so students keep the deletes they already
-- had (e.g. their own pending documents).
do $nodelete$
declare t text;
begin
  foreach t in array array['ip_student_records','ip_student_profiles','ip_marks','ip_documents',
      'ip_exceptions','ip_applications','ip_position_applications','ip_round_results','ip_assessment_scores'] loop
    execute format('drop policy if exists %I on public.%I', t || '_delete_guard', t);
    execute format('create policy %I on public.%I as restrictive for delete
                      using (public.ip_can_delete_student_data() or lower(email) = public.current_email())', t || '_delete_guard', t);
  end loop;
end
$nodelete$;

-- Deleting a drive, round, cycle or assessment also deletes the student data under
-- it, so college admins may delete one only while it has none.
create or replace function public.ip_has_student_data(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'position'   then exists (select 1 from public.ip_position_applications where position_id = p_id)
    when 'round'      then exists (select 1 from public.ip_round_results where round_id = p_id)
    when 'cycle'      then exists (select 1 from public.ip_applications where cycle_id = p_id)
    when 'assessment' then exists (select 1 from public.ip_assessment_scores where assessment_id = p_id)
    else true end;
$$;
drop policy if exists ip_positions_delete_guard on public.ip_positions;
create policy ip_positions_delete_guard on public.ip_positions as restrictive for delete
  using (public.ip_can_delete_student_data() or not public.ip_has_student_data('position', id));
drop policy if exists ip_rounds_delete_guard on public.ip_rounds;
create policy ip_rounds_delete_guard on public.ip_rounds as restrictive for delete
  using (public.ip_can_delete_student_data() or not public.ip_has_student_data('round', id));
drop policy if exists ip_cycles_delete_guard on public.ip_cycles;
create policy ip_cycles_delete_guard on public.ip_cycles as restrictive for delete
  using (public.ip_can_delete_student_data() or not public.ip_has_student_data('cycle', id));
drop policy if exists ip_assessments_delete_guard on public.ip_assessments;
create policy ip_assessments_delete_guard on public.ip_assessments as restrictive for delete
  using (public.ip_can_delete_student_data() or not public.ip_has_student_data('assessment', id));

-- Postgres (and Supabase's default privileges) let anyone, signed out
-- included, call a new function. Portal functions are for signed-in users
-- only; RLS policies call the helpers, so authenticated keeps them.
do $grants$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_proc p
           where p.pronamespace = 'public'::regnamespace and p.proname like 'ip\_%' loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;
notify pgrst, 'reload schema';

-- ---------- Check ----------------------------------------------------------
-- The result grid should list 19 tables, the ip_ functions and the bucket.
select 'table' as kind, table_name as name from information_schema.tables
  where table_schema = 'public' and table_name like 'ip\_%'
union all
select 'function', routine_name from information_schema.routines
  where routine_schema = 'public' and routine_name like 'ip\_%'
union all
select 'bucket', id from storage.buckets where id = 'ip-resumes'
order by 1, 2;
