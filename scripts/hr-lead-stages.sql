-- HR leads: new stages JD received, Profile screening, Virtual drive, Campus drive.
-- Safe to re-run: only widens the list of allowed stages. No row is changed or deleted.
begin;
alter table public.ip_hr_leads drop constraint if exists ip_hr_leads_lead_stage_check;
alter table public.ip_hr_leads add constraint ip_hr_leads_lead_stage_check check (lead_stage in
  ('new','contacted','follow_up','interested','jd_received','profile_screening','virtual_drive','campus_drive','drive_scheduled','not_interested','closed'));
commit;
notify pgrst, 'reload schema';
