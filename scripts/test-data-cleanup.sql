-- Removes ONLY the rows added by scripts/test-data.sql. Run: npm run db:test-data -- --cleanup
begin;
create temporary table _t (email text) on commit drop;
insert into _t select email from public.ip_student_records where email = 'ps616283@gmail.com' or email like '%@example.edu';
insert into _t values ('ps616283@gmail.com');

delete from public.ip_positions where company like '[TEST]%';               -- cascades rounds, results, applicants
delete from public.ip_cycles where name like '[TEST]%';                     -- cascades cycle applications
delete from public.ip_readiness_posts where title like '[TEST]%';
delete from public.ip_assessments where name like '[TEST]%';                -- cascades scores
delete from public.ip_round_results where email in (select email from _t);
delete from public.ip_position_applications where email in (select email from _t);
delete from public.ip_applications where email in (select email from _t);
delete from public.ip_assessment_scores where email in (select email from _t);
delete from public.ip_exceptions where email in (select email from _t);
delete from public.ip_documents where email in (select email from _t) and path like 'test-data/%';
delete from public.ip_marks where email in (select email from _t);
delete from public.ip_student_profiles where email in (select email from _t);
delete from public.ip_student_records where email in (select email from _t);
delete from public.ip_audit_log where changes->>'test' = 'true'
   or (actor_email is null and (student_email in (select email from _t) or changes::text like '%[TEST]%'));
commit;
