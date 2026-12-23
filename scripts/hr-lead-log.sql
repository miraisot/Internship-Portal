-- HR leads: communication log. Safe to re-run: adds one table and one function; no existing row is changed or deleted.
begin;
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
commit;
notify pgrst, 'reload schema';
