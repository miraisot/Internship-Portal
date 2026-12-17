-- HR leads: several colleges per lead + work mode. Additive and safe to re-run:
-- adds two new columns, copies each lead's existing college into the new list.
-- Nothing is dropped, deleted or overwritten.
begin;
alter table public.ip_hr_leads add column if not exists campuses text[] not null default '{}';
alter table public.ip_hr_leads add column if not exists work_mode text not null default '';
-- Backfill only leads whose new list is still empty.
update public.ip_hr_leads set campuses = array[campus] where campuses = '{}';
-- Constraint is on the brand-new column only (all values are '' now).
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'ip_hr_leads_work_mode_check') then
    alter table public.ip_hr_leads add constraint ip_hr_leads_work_mode_check check (work_mode in ('','onsite','hybrid','remote'));
  end if;
end $$;
commit;
notify pgrst, 'reload schema';
