-- Sample data for the Companies tab, so the pipeline can be tried out.
--   npm run db:sample          (or paste into the Supabase SQL Editor)
--   npm run db:sample:remove   (removes it again)
-- Every sample company's name ends in "(sample)". Contacts use example.com
-- addresses and sample positions are CLOSED, so students never see them.
-- Re-running replaces the samples. Dates are relative to today, so the
-- follow-ups show up as overdue, due today, soon and later.

-- Start clean (same as sample-companies-remove.sql)
delete from public.ip_positions
  where company_id in (select id from public.ip_companies where name like '% (sample)');
delete from public.ip_companies where name like '% (sample)';

do $sample$
declare
  c uuid; k1 uuid; k2 uuid; p uuid;
  d timestamptz := now();
begin
  -- 1. Nimbus Labs: profiles shared, follow-up due TODAY
  insert into public.ip_companies (name, website, industry, location, notes)
    values ('Nimbus Labs (sample)', 'nimbus.example.com', 'SaaS / product', 'Bengaluru',
            'Series A, ~80 people. Hires 2–3 frontend interns every summer.') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, phone, warmth)
    values (c, 'Ananya Rao', 'HR lead', 'ananya@nimbus.example.com', '+91 90000 00001', 'warm') returning id into k1;
  insert into public.ip_company_contacts (company_id, name, title, email, warmth)
    values (c, 'Vikram Shah', 'CTO', 'vikram@nimbus.example.com', 'unknown') returning id into k2;
  insert into public.ip_company_activities (company_id, contact_id, kind, outcome, note, follow_up_on, created_at) values
    (c, k1, 'call',  'no_response',     'Rang twice, no answer.', current_date - 11, d - interval '14 days'),
    (c, k1, 'call',  'hiring',          'Picked up. Hiring 2 frontend interns, will send the JD this week.', current_date - 7, d - interval '10 days'),
    (c, k1, 'email', 'jd_received',     'JD received: Frontend Intern, React + TypeScript, 6 months.', current_date - 1, d - interval '7 days'),
    (c, k1, 'email', 'profiles_shared', 'Sent 3 profiles from the pool. Ananya will reply after the CTO reviews.', current_date, d - interval '5 days');
  insert into public.ip_positions (company, company_id, role, description, location, stipend, status)
    values ('Nimbus Labs (sample)', c, 'Frontend Intern', 'React + TypeScript, 6 months.', 'Bengaluru', '₹25,000/month', 'closed')
    returning id into p;
  insert into public.ip_position_applications (position_id, email, status) values
    (p, 'student1.sample@example.com', 'shortlisted'),
    (p, 'student2.sample@example.com', 'shortlisted'),
    (p, 'student3.sample@example.com', 'applied');

  -- 2. Kestrel AI: cold, no response, follow-up OVERDUE
  insert into public.ip_companies (name, website, industry, location)
    values ('Kestrel AI (sample)', 'kestrel.example.com', 'AI / ML', 'Hyderabad') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, linkedin, warmth)
    values (c, 'Rohan Mehta', 'Talent acquisition', 'rohan@kestrel.example.com', 'https://www.linkedin.com/in/example', 'cold') returning id into k1;
  insert into public.ip_company_activities (company_id, contact_id, kind, outcome, note, follow_up_on, created_at) values
    (c, k1, 'linkedin', 'no_response', 'Sent a connection request with a note about our Agentic AI track.', current_date - 6, d - interval '9 days');

  -- 3. Bluefin Payments: hiring in January, call back LATER
  insert into public.ip_companies (name, website, industry, location)
    values ('Bluefin Payments (sample)', 'bluefin.example.com', 'FinTech', 'Mumbai') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, phone, warmth)
    values (c, 'Priya Nair', 'Engineering manager', 'priya@bluefin.example.com', '+91 90000 00003', 'warm') returning id into k1;
  insert into public.ip_company_activities (company_id, contact_id, kind, outcome, note, follow_up_on, created_at) values
    (c, k1, 'meeting', 'call_back', 'Good call. Budget for interns opens in January; asked us to call back mid-Jan.', current_date + 40, d - interval '20 days');

  -- 4. Orbit EdTech: not hiring, check back in ~2 months
  insert into public.ip_companies (name, website, industry, location)
    values ('Orbit EdTech (sample)', 'orbit.example.com', 'EdTech', 'Pune') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, warmth)
    values (c, 'Sameer Kulkarni', 'Co-founder', 'sameer@orbit.example.com', 'cold') returning id into k1;
  insert into public.ip_company_activities (company_id, contact_id, kind, outcome, note, follow_up_on, created_at) values
    (c, k1, 'call', 'not_hiring', 'Hiring freeze this quarter.', current_date + 60, d - interval '30 days');

  -- 5. Tessellate Systems: hired one of ours, left feedback
  insert into public.ip_companies (name, website, industry, location, notes)
    values ('Tessellate Systems (sample)', 'tessellate.example.com', 'IT services', 'Remote',
            'Our best partner so far. Open to a second intern next cycle.') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, warmth)
    values (c, 'Kavya Iyer', 'People partner', 'kavya@tessellate.example.com', 'warm') returning id into k1;
  insert into public.ip_company_contacts (company_id, name, title, email, warmth)
    values (c, 'Arjun Das', 'Tech lead', 'arjun@tessellate.example.com', 'warm') returning id into k2;
  insert into public.ip_company_activities (company_id, contact_id, kind, outcome, note, follow_up_on, rating, created_at) values
    (c, k1, 'call',     'hiring',          'Need one Agentic AI intern.', null, null, d - interval '60 days'),
    (c, k1, 'email',    'jd_received',     'JD: Agentic AI Intern (LangGraph, Python).', null, null, d - interval '55 days'),
    (c, k1, 'email',    'profiles_shared', 'Shared 2 profiles.', null, null, d - interval '50 days'),
    (c, k2, 'meeting',  'interviewing',    'Both students in technical rounds.', null, null, d - interval '40 days'),
    (c, k1, 'email',    'hired',           'Offer accepted by student4.', null, null, d - interval '30 days'),
    (c, k2, 'feedback', null,              'Strong on fundamentals and shipping. Needs more practice explaining design trade-offs.', null, 4, d - interval '10 days');
  insert into public.ip_positions (company, company_id, role, description, location, stipend, status)
    values ('Tessellate Systems (sample)', c, 'Agentic AI Intern', 'LangGraph, Python, 6 months.', 'Remote', '₹30,000/month', 'closed')
    returning id into p;
  insert into public.ip_position_applications (position_id, email, status, created_at, status_changed_at) values
    (p, 'student4.sample@example.com', 'accepted', d - interval '50 days', d - interval '30 days'),
    (p, 'student5.sample@example.com', 'rejected', d - interval '50 days', d - interval '35 days');

  -- 6. Pixelforge Games: hiring, JD expected SOON
  insert into public.ip_companies (name, website, industry, location)
    values ('Pixelforge Games (sample)', 'pixelforge.example.com', 'Gaming', 'Bengaluru') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, warmth)
    values (c, 'Meera Joshi', 'Studio manager', 'meera@pixelforge.example.com', 'warm') returning id into k1;
  insert into public.ip_company_activities (company_id, contact_id, kind, outcome, note, follow_up_on, created_at) values
    (c, k1, 'call', 'hiring', 'Want a web dev intern for their tools team. JD coming.', current_date + 2, d - interval '1 day');

  -- 7. Ridgeway Consulting: not contacted yet
  insert into public.ip_companies (name, website, industry, location)
    values ('Ridgeway Consulting (sample)', 'ridgeway.example.com', 'Consulting', 'Delhi NCR') returning id into c;
  insert into public.ip_company_contacts (company_id, name, title, email, warmth)
    values (c, 'Neha Gupta', 'HR', 'neha@ridgeway.example.com', 'unknown');
end
$sample$;

select stage, count(*) from public.ip_companies where name like '% (sample)' group by stage order by stage;
