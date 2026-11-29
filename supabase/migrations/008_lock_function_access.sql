-- =====================================================================
-- RollCall Pro 008: SECURITY FIX. Lock down who may call each function.
-- Run in: SQL Editor. Safe to run more than once.
--
-- Why: Postgres gives EXECUTE on every new function to everyone (PUBLIC)
-- by default, and my earlier "default privileges" line could not undo that.
-- So anonymous visitors could call internal helpers such as notify(),
-- log_activity(), check_rate_limit() and lookup_class_by_code().
-- This removes that access, then grants back only what is needed.
-- =====================================================================

-- 1) Remove EXECUTE from everyone on every function in the public schema.
revoke execute on all functions in schema public from public, anon, authenticated;

-- 2) Future functions created by postgres will not be public by default.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- 3) Edge Functions (service role) may call everything.
grant execute on all functions in schema public to service_role;

-- 4) Signed-in clients: only the functions the app actually calls.
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.my_class_id() to authenticated;
grant execute on function public.my_student_class_id() to authenticated;
grant execute on function public.cr_can_see_student(uuid) to authenticated;
grant execute on function public.is_my_cr(uuid) to authenticated;

grant execute on function public.review_cr_application(uuid, boolean, text) to authenticated;
grant execute on function public.set_cr_account_status(uuid, public.account_status) to authenticated;
grant execute on function public.create_class_group(text, text, text, text, text, text) to authenticated;
grant execute on function public.regenerate_class_code() to authenticated;
grant execute on function public.decide_membership(uuid, boolean) to authenticated;
grant execute on function public.create_attendance_session(uuid, text, text, date, timestamptz, timestamptz, public.attendance_method, double precision, double precision, integer, integer, integer) to authenticated;
grant execute on function public.open_session(uuid) to authenticated;
grant execute on function public.close_session(uuid) to authenticated;
grant execute on function public.decide_late_attendance(uuid, boolean) to authenticated;
grant execute on function public.submit_attendance(uuid, text, text, double precision, double precision, double precision) to authenticated;
grant execute on function public.admin_stats() to authenticated;
grant execute on function public.cr_stats() to authenticated;
grant execute on function public.student_stats() to authenticated;
grant execute on function public.student_course_summary() to authenticated;
