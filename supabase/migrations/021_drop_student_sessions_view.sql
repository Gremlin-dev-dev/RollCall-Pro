-- =====================================================================
-- RollCall Pro 021: remove the old student_sessions view
-- Run ONLY AFTER the new app code (which uses list_student_sessions) is live.
-- Last query: should return no rows.
-- =====================================================================
drop view if exists public.student_sessions;

select table_name from information_schema.views where table_schema = 'public' and table_name = 'student_sessions';
