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

-- College admins manage only their own college. Super admins are
-- Web-Evaluator admins (profiles.role = 'admin') and see every college.
create table if not exists public.ip_campus_admins (
  email text primary key,                       -- lowercased; can be added before they sign up
  campus text not null check (campus in ('Hi-Tech','RGIB','JU')),
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- College of the signed-in college admin (null if not one)
create or replace function public.ip_admin_campus() returns text
language sql stable security definer set search_path = public as $$
  select campus from public.ip_campus_admins where lower(email) = public.current_email();
$$;

-- Can the signed-in user manage this college? Super admins: any college.
create or replace function public.ip_can_manage(p_campus text) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (p_campus is not null and p_campus = public.ip_admin_campus());
$$;

-- Placement coordinators run company outreach and placements for every
-- college: companies, contacts, calls, positions and applicants. They do not
-- manage student records, exceptions or selection cycles.
create table if not exists public.ip_coordinators (
  email text primary key,                       -- lowercased; can be added before they sign up
  added_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create or replace function public.ip_is_coordinator() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.ip_coordinators where lower(email) = public.current_email());
$$;

create or replace function public.ip_is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or public.ip_admin_campus() is not null or public.ip_is_coordinator();
$$;

-- A student's college: import sheet, else Web-Evaluator profile, else roster
create or replace function public.ip_student_campus(p_email text) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select campus from public.ip_student_records where lower(email) = lower(p_email)),
    (select campus from public.profiles where lower(email) = lower(p_email)),
    (select campus from public.student_roster where lower(email) = lower(p_email)));
$$;

create or replace function public.ip_my_campus() returns text
language sql stable security definer set search_path = public as $$
  select public.ip_student_campus(public.current_email());
$$;

-- Who am I in the portal? Used by the app to pick admin views.
create or replace function public.ip_whoami() returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('super', public.is_admin(), 'admin_campus', public.ip_admin_campus(),
                           'coordinator', public.ip_is_coordinator(), 'campus', public.ip_my_campus());
$$;

-- ---------- Helper: is this student currently in the pool? ---------------
create or replace function public.ip_in_pool(p_email text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.ip_applications
    where lower(email) = lower(p_email) and stage = 'pool' and pool_until >= current_date
  );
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
-- When an applicant's status last changed (used for "placed per month").
alter table public.ip_position_applications add column if not exists status_changed_at timestamptz not null default now();
create or replace function public.ip_pos_app_stamp() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status then new.status_changed_at := now(); end if;
  return new;
end $$;
drop trigger if exists ip_pos_app_stamp on public.ip_position_applications;
create trigger ip_pos_app_stamp before update on public.ip_position_applications
  for each row execute function public.ip_pos_app_stamp();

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
-- Positions: super admins any; a college admin only positions open to just their college
drop policy if exists ip_positions_admin on public.ip_positions;
create policy ip_positions_admin on public.ip_positions for all
  using (public.is_admin() or public.ip_is_coordinator()
         or (public.ip_admin_campus() is not null and campuses = array[public.ip_admin_campus()]))
  with check (public.is_admin() or public.ip_is_coordinator()
         or (public.ip_admin_campus() is not null and campuses = array[public.ip_admin_campus()]));
drop policy if exists ip_positions_staff_read on public.ip_positions;
create policy ip_positions_staff_read on public.ip_positions for select
  using (public.ip_admin_campus() is not null and (campuses = '{}' or public.ip_admin_campus() = any(campuses)));
-- Position applicants: managed by the student's college admin (or super admin)
drop policy if exists ip_pos_apps_admin on public.ip_position_applications;
create policy ip_pos_apps_admin on public.ip_position_applications for all
  using (public.ip_is_coordinator() or public.ip_can_manage(public.ip_student_campus(email)))
  with check (public.ip_is_coordinator() or public.ip_can_manage(public.ip_student_campus(email)));
-- Coordinators see who is in the talent pool (to match students to JDs), all colleges, read-only.
drop policy if exists ip_applications_coordinator on public.ip_applications;
create policy ip_applications_coordinator on public.ip_applications for select
  using (public.ip_is_coordinator() and stage in ('pool','placed'));
-- Coordinators list: super admins manage it; a coordinator can see their own row
alter table public.ip_coordinators enable row level security;
drop policy if exists ip_coordinators_super on public.ip_coordinators;
create policy ip_coordinators_super on public.ip_coordinators for all
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists ip_coordinators_self on public.ip_coordinators;
create policy ip_coordinators_self on public.ip_coordinators for select
  using (lower(email) = public.current_email());
-- College admins list: super admins manage it; a college admin can see their own row
alter table public.ip_campus_admins enable row level security;
drop policy if exists ip_campus_admins_super on public.ip_campus_admins;
create policy ip_campus_admins_super on public.ip_campus_admins for all
  using (public.is_admin()) with check (public.is_admin());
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
);

-- Everyone signed in: read cycles and open positions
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
drop policy if exists ip_pos_apps_self_insert on public.ip_position_applications;
create policy ip_pos_apps_self_insert on public.ip_position_applications for insert with check (
  lower(email) = public.current_email() and status = 'applied' and public.ip_in_pool(email)
  and exists (select 1 from public.ip_positions p where p.id = position_id and p.status = 'open'
              and (p.campuses = '{}' or public.ip_my_campus() = any(p.campuses)))
);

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
  if not (coalesce(r.cgpa, 0) > 8 or coalesce(r.last_sem_sgpa, 0) > 8) then reasons := array_append(reasons, 'CGPA and last-semester SGPA not above 8'::text); end if;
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
  create policy ip_resumes_delete on storage.objects for delete using (
    bucket_id = 'ip-resumes' and ((storage.foldername(name))[1] = auth.uid()::text
      or public.ip_can_manage(public.ip_student_campus(
           (select pr.email from public.profiles pr where pr.id::text = (storage.foldername(name))[1]))))
  );
exception when others then
  -- Tables above are kept; set up the bucket in the dashboard instead.
  raise warning 'Resume storage not set up (%): create a private bucket "ip-resumes" in Storage.', sqlerrm;
end
$storage$;

-- ---------- Company outreach pipeline (CRM) ------------------------------
-- The placement team reaches out to companies, often several contacts (POCs)
-- per company. Each call/email/meeting is logged as an activity; logging an
-- outcome moves the company to that stage and sets the next follow-up date.
-- Companies are shared across colleges: every staff member sees all of them.
-- Stages (keep in sync with src/lib/crm.ts):
--   new, no_response, call_back, not_hiring, hiring, jd_received,
--   profiles_shared, interviewing, hired, closed
create table if not exists public.ip_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  website text not null default '',
  industry text not null default '',
  location text not null default '',
  stage text not null default 'new' check (stage in ('new','no_response','call_back','not_hiring','hiring',
    'jd_received','profiles_shared','interviewing','hired','closed')),
  next_follow_up date,
  owner_email text not null default '' check (owner_email = '' or owner_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  notes text not null default '',
  created_by text not null default coalesce(public.current_email(), ''),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists ip_companies_name_uniq on public.ip_companies (lower(name));
create index if not exists ip_companies_follow_up_idx on public.ip_companies (next_follow_up);

-- People at a company. warm = talks to us; cold = not responding.
create table if not exists public.ip_company_contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.ip_companies(id) on delete cascade,
  name text not null check (btrim(name) <> ''),
  title text not null default '',
  email text not null default '' check (email = '' or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone text not null default '' check (phone = '' or phone ~ '^[+0-9 ()-]{7,20}$'),
  linkedin text not null default '',
  warmth text not null default 'unknown' check (warmth in ('warm','cold','unknown')),
  notes text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists ip_company_contacts_company_idx on public.ip_company_contacts (company_id);
-- The same person can't be added twice to one company.
create unique index if not exists ip_company_contacts_email_uniq
  on public.ip_company_contacts (company_id, lower(email)) where email <> '';

-- Every touchpoint, plus feedback from the company (rating 1-5).
create table if not exists public.ip_company_activities (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.ip_companies(id) on delete cascade,
  contact_id uuid references public.ip_company_contacts(id) on delete set null,
  kind text not null default 'call' check (kind in ('call','email','meeting','linkedin','note','feedback')),
  outcome text check (outcome in ('new','no_response','call_back','not_hiring','hiring',
    'jd_received','profiles_shared','interviewing','hired','closed')),
  note text not null default '',
  rating int check (rating between 1 and 5),
  follow_up_on date,
  created_by text not null default coalesce(public.current_email(), ''),
  created_at timestamptz not null default now()
);
create index if not exists ip_company_activities_company_idx on public.ip_company_activities (company_id, created_at desc);

-- A position (JD) can come from a company in the pipeline.
alter table public.ip_positions add column if not exists company_id uuid references public.ip_companies(id) on delete set null;

-- Logging an activity updates the company: an outcome sets the stage, and
-- the follow-up date (the app fills a default per outcome) becomes the next one.
create or replace function public.ip_on_company_activity() returns trigger
language plpgsql as $$
begin
  update public.ip_companies set
    stage = coalesce(new.outcome, stage),
    next_follow_up = case when new.outcome is not null or new.follow_up_on is not null
                          then new.follow_up_on else next_follow_up end,
    updated_at = now()
  where id = new.company_id;
  return new;
end $$;
drop trigger if exists ip_company_activity on public.ip_company_activities;
create trigger ip_company_activity after insert on public.ip_company_activities
  for each row execute function public.ip_on_company_activity();

alter table public.ip_companies          enable row level security;
alter table public.ip_company_contacts   enable row level security;
alter table public.ip_company_activities enable row level security;
-- Staff (super admins and college admins) work the pipeline together;
-- only super admins and coordinators delete companies (kept in the change log).
drop policy if exists ip_companies_staff on public.ip_companies;
create policy ip_companies_staff on public.ip_companies for select using (public.ip_is_staff());
drop policy if exists ip_companies_staff_ins on public.ip_companies;
create policy ip_companies_staff_ins on public.ip_companies for insert with check (public.ip_is_staff());
drop policy if exists ip_companies_staff_upd on public.ip_companies;
create policy ip_companies_staff_upd on public.ip_companies for update using (public.ip_is_staff()) with check (public.ip_is_staff());
drop policy if exists ip_companies_super_del on public.ip_companies;
create policy ip_companies_super_del on public.ip_companies for delete using (public.is_admin() or public.ip_is_coordinator());
drop policy if exists ip_company_contacts_staff on public.ip_company_contacts;
create policy ip_company_contacts_staff on public.ip_company_contacts for all
  using (public.ip_is_staff()) with check (public.ip_is_staff());
-- Activities are a log: staff add and read; only the author, a coordinator or a super admin removes one.
drop policy if exists ip_company_activities_read on public.ip_company_activities;
create policy ip_company_activities_read on public.ip_company_activities for select using (public.ip_is_staff());
drop policy if exists ip_company_activities_ins on public.ip_company_activities;
create policy ip_company_activities_ins on public.ip_company_activities for insert
  with check (public.ip_is_staff() and created_by = coalesce(public.current_email(), ''));
drop policy if exists ip_company_activities_del on public.ip_company_activities;
create policy ip_company_activities_del on public.ip_company_activities for delete
  using (public.is_admin() or public.ip_is_coordinator() or created_by = public.current_email());

-- ---------- Readiness tracker (3-week sprint) ----------------------------
-- One row per student: where they stand on the six readiness items, the
-- latest gate scores (out of 20, pass 12) and links to the evidence. Every
-- imported student shows in the tracker; a missing row means "not started".
-- Staff edit it (college admins for their college, coordinators and super
-- admins for all). Students read their own row and post their own links
-- through ip_readiness_submit(); they can't change statuses or scores.
create table if not exists public.ip_readiness (
  email text primary key check (email = lower(email) and email like '%@%'),
  mentor_email text not null default '' check (mentor_email = '' or mentor_email like '%@%'),
  resume   text not null default 'not_started' check (resume   in ('not_started','in_progress','passed','blocked')),
  webdev   text not null default 'not_started' check (webdev   in ('not_started','in_progress','passed','blocked')),
  agentic  text not null default 'not_started' check (agentic  in ('not_started','in_progress','passed','blocked')),
  github   text not null default 'not_started' check (github   in ('not_started','in_progress','passed','blocked')),
  linkedin text not null default 'not_started' check (linkedin in ('not_started','in_progress','passed','blocked')),
  practice text not null default 'not_started' check (practice in ('not_started','in_progress','passed','blocked')),
  resume_score  int check (resume_score between 0 and 20),
  product_score int check (product_score between 0 and 20),
  resume_url text not null default '',
  webdev_live text not null default '',
  agentic_live text not null default '',
  github_url text not null default '',
  linkedin_url text not null default '',
  analytics_url text not null default '',
  next_step text not null default '',
  next_due date,
  notes text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
create index if not exists ip_readiness_mentor_idx on public.ip_readiness (mentor_email);

create or replace function public.ip_readiness_stamp() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(public.current_email(), '');
  return new;
end $$;
drop trigger if exists ip_readiness_stamp on public.ip_readiness;
create trigger ip_readiness_stamp before insert or update on public.ip_readiness
  for each row execute function public.ip_readiness_stamp();

alter table public.ip_readiness enable row level security;
drop policy if exists ip_readiness_staff on public.ip_readiness;
create policy ip_readiness_staff on public.ip_readiness for all
  using (public.ip_is_coordinator() or public.ip_can_manage(public.ip_student_campus(email)))
  with check (public.ip_is_coordinator() or public.ip_can_manage(public.ip_student_campus(email)));
drop policy if exists ip_readiness_self on public.ip_readiness;
create policy ip_readiness_self on public.ip_readiness for select using (email = public.current_email());

-- The tracker's roster: every imported student the signed-in staff member
-- can see, with only what the tracker needs (no attendance or discipline data).
create or replace function public.ip_readiness_roster()
returns table (email text, name text, year int, campus text)
language sql stable security definer set search_path = public as $$
  select lower(r.email), r.name, r.year, coalesce(r.campus, public.ip_student_campus(r.email))
  from public.ip_student_records r
  where public.ip_is_coordinator() or public.ip_can_manage(coalesce(r.campus, public.ip_student_campus(r.email)))
  order by r.name nulls last, r.email;
$$;

-- A student posts links to their own evidence. Only the link fields change;
-- a blank argument leaves that link as it was.
create or replace function public.ip_readiness_submit(
  p_resume_url text default '', p_webdev_live text default '', p_agentic_live text default '',
  p_github_url text default '', p_linkedin_url text default '', p_analytics_url text default ''
) returns void
language plpgsql security definer set search_path = public as $$
declare
  me text := public.current_email();
  v text;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  foreach v in array array[p_resume_url, p_webdev_live, p_agentic_live, p_github_url, p_linkedin_url, p_analytics_url] loop
    if coalesce(v, '') <> '' and v !~* '^https?://[^ ]+$' then
      raise exception 'Links must start with http:// or https:// (got "%").', v;
    end if;
  end loop;
  insert into public.ip_readiness (email) values (me) on conflict (email) do nothing;
  update public.ip_readiness set
    resume_url    = coalesce(nullif(p_resume_url, ''), resume_url),
    webdev_live   = coalesce(nullif(p_webdev_live, ''), webdev_live),
    agentic_live  = coalesce(nullif(p_agentic_live, ''), agentic_live),
    github_url    = coalesce(nullif(p_github_url, ''), github_url),
    linkedin_url  = coalesce(nullif(p_linkedin_url, ''), linkedin_url),
    analytics_url = coalesce(nullif(p_analytics_url, ''), analytics_url)
  where email = me;
end $$;

-- ---------- Change log (audit trail) ------------------------------------
-- Every insert, update and delete on portal tables is recorded with who did
-- it and when. Updates store only the fields that changed ({field: [old, new]});
-- deletes store the whole old row, so anything removed can be put back.
-- Nobody can edit or delete log rows through the API (no write policies).
create table if not exists public.ip_audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor_email text,                              -- null = SQL editor / script
  table_name text not null,
  row_id text,
  ref_id text,                                   -- parent: company, position or cycle id
  action text not null check (action in ('insert','update','delete')),
  changes jsonb not null default '{}'
);
create index if not exists ip_audit_log_at_idx on public.ip_audit_log (at desc);
create index if not exists ip_audit_log_row_idx on public.ip_audit_log (table_name, row_id);
create index if not exists ip_audit_log_ref_idx on public.ip_audit_log (ref_id);

create or replace function public.ip_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  d jsonb := '{}';
  k text;
begin
  if tg_op = 'UPDATE' then
    for k in select jsonb_object_keys(n) loop
      -- bookkeeping columns change on every save; skip them
      if k not in ('updated_at','updated_by','status_changed_at','imported_at','imported_by') and (o->k) is distinct from (n->k) then
        d := d || jsonb_build_object(k, jsonb_build_array(o->k, n->k));
      end if;
    end loop;
    if d = '{}'::jsonb then return null; end if;   -- nothing really changed
  else
    d := coalesce(n, o);
  end if;
  insert into public.ip_audit_log (actor_email, table_name, row_id, ref_id, action, changes)
  values (public.current_email(), tg_table_name,
          coalesce(n->>'id', o->>'id', n->>'email', o->>'email'),
          coalesce(n->>'company_id', o->>'company_id', n->>'position_id', o->>'position_id', n->>'cycle_id', o->>'cycle_id'),
          lower(tg_op), d);
  return null;
end $$;

do $audit$
declare t text;
begin
  foreach t in array array['ip_student_records','ip_exceptions','ip_cycles','ip_applications','ip_positions',
    'ip_position_applications','ip_campus_admins','ip_coordinators','ip_companies','ip_company_contacts',
    'ip_company_activities','ip_readiness'] loop
    execute format('drop trigger if exists ip_audit on public.%I', t);
    execute format('create trigger ip_audit after insert or update or delete on public.%I
                    for each row execute function public.ip_audit()', t);
  end loop;
end
$audit$;

alter table public.ip_audit_log enable row level security;
-- Super admins read everything. Coordinators read the placement side
-- (companies, contacts, calls, positions, applicants) for every college.
drop policy if exists ip_audit_read on public.ip_audit_log;
create policy ip_audit_read on public.ip_audit_log for select using (
  public.is_admin() or (public.ip_is_coordinator() and table_name in
    ('ip_companies','ip_company_contacts','ip_company_activities','ip_positions','ip_position_applications','ip_readiness')));

-- ---------- API access ------------------------------------------------------
-- Newer Supabase projects don't expose new tables to the Data API
-- automatically. Grant the signed-in role explicitly (RLS above still decides
-- which rows each user sees), then tell the API to reload its schema cache.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.ip_student_records, public.ip_exceptions, public.ip_cycles,
  public.ip_applications, public.ip_positions, public.ip_position_applications,
  public.ip_campus_admins, public.ip_companies, public.ip_company_contacts,
  public.ip_company_activities, public.ip_coordinators, public.ip_readiness
  to authenticated;
grant select on public.ip_audit_log to authenticated;
grant execute on function
  public.ip_in_pool(text), public.ip_whoami(), public.ip_my_campus(),
  public.ip_list_projects(), public.ip_push_assignments(uuid), public.ip_pull_scores(uuid),
  public.ip_readiness_roster(), public.ip_readiness_submit(text, text, text, text, text, text)
  to authenticated;
notify pgrst, 'reload schema';

-- ---------- Check ----------------------------------------------------------
-- The result grid should list 13 tables, 19 functions and the bucket.
select 'table' as kind, table_name as name from information_schema.tables
  where table_schema = 'public' and table_name like 'ip\_%'
union all
select 'function', routine_name from information_schema.routines
  where routine_schema = 'public' and routine_name like 'ip\_%'
union all
select 'bucket', id from storage.buckets where id = 'ip-resumes'
order by 1, 2;
