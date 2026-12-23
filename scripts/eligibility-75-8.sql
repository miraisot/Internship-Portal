-- Eligibility: 75% attendance or more and CGPA 8 or more, for cycles and for every drive.
-- Safe to re-run: replaces two functions. No row is changed or deleted.
begin;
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

create or replace function public.ip_meets_drive(p_position uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select coalesce(r.attendance_pct, 0) >= 75 and coalesce(r.cgpa, 0) >= 8
       and (p.max_backlogs is null or coalesce(r.backlogs, 0) <= p.max_backlogs)
       and (p.batches = '{}' or r.batch = any(p.batches))
    from public.ip_positions p, public.ip_student_records r
    where p.id = p_position and lower(r.email) = public.current_email()), false);
$$;
commit;
notify pgrst, 'reload schema';
