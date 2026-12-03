-- Removes the sample companies added by sample-companies.sql: every company
-- whose name ends in "(sample)", its contacts, activity, linked positions and
-- their (fake) applicants. Real data is not touched.
--   npm run db:sample:remove
delete from public.ip_positions
  where company_id in (select id from public.ip_companies where name like '% (sample)');
delete from public.ip_companies where name like '% (sample)';
