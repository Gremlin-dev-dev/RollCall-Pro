-- =====================================================================
-- RollCall Pro 018: remember when a CR was emailed about their application
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- Last query: should list decision_emailed_at.
-- =====================================================================
alter table public.cr_applications add column if not exists decision_emailed_at timestamptz;

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'cr_applications' and column_name = 'decision_emailed_at';
