-- =====================================================================
-- RollCall Pro 006: make sure the Edge Functions' service role can read
-- and write the tables (student-login reads profiles directly).
-- Run in: Supabase Dashboard > SQL Editor. Safe to run more than once.
-- =====================================================================
grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
