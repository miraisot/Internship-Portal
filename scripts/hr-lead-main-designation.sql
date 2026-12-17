-- HR leads: designation of the main contact (hr_name / hr_mobile / hr_email).
-- Additive and safe to re-run: adds one new column, empty for existing leads.
-- No existing column or value is changed, and nothing is deleted.
alter table public.ip_hr_leads add column if not exists hr_designation text not null default '';
notify pgrst, 'reload schema';
