-- =====================================================================
-- RollCall Pro 005: create THE platform administrator (run ONCE, manually)
-- Not a migration. Steps:
--  1. Supabase Dashboard > Authentication > Users > Add user (email + strong
--     password, tick "Auto Confirm User").
--  2. Replace YOUR_ADMIN_EMAIL below with that exact email, then run this
--     script in the SQL Editor.
-- A unique index guarantees a second administrator can never be created.
-- =====================================================================
insert into public.profiles (id, role, status, full_name, email)
select u.id, 'admin', 'active', 'Platform Administrator', u.email
from auth.users u
where lower(u.email) = lower('YOUR_ADMIN_EMAIL')
on conflict (id) do update set role = 'admin', status = 'active';

-- Should return exactly one row:
select id, email, role, status from public.profiles where role = 'admin';
