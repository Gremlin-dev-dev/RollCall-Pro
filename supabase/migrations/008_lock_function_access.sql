-- =====================================================================
-- RollCall Pro 008: lock down who may call each database function.
-- Run in: Supabase SQL Editor. SAFE TO RE-RUN at any time.
--
-- Why this exists: Postgres lets everyone run new functions by default.
-- This removes that access, then grants back ONLY the functions the app
-- calls from the browser (the allow-list below).
--
-- When you add a new function that the app must call from the browser:
--   1) add its name to the allow-list below, and
--   2) run this file again.
-- Internal helpers (notify, log_activity, finalize_session, ...) must
-- NOT be in the list.
-- =====================================================================

-- 1) Remove EXECUTE from everyone on every function in the public schema.
revoke execute on all functions in schema public from public, anon, authenticated;

-- 2) Future functions created by postgres will not be public by default.
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- 3) Edge Functions (service role) may call everything.
grant execute on all functions in schema public to service_role;

-- 4) Signed-in users: only the allow-list. Works for functions that exist
--    at the moment this runs, so it never fails on a not-yet-created function.
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as signature
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        -- used inside security rules
        'my_role', 'is_admin', 'my_class_id', 'my_student_class_id', 'cr_can_see_student', 'is_my_cr',
        -- administrator
        'review_cr_application', 'set_cr_account_status', 'admin_stats',
        -- class representative
        'create_class_group', 'regenerate_class_code', 'decide_membership',
        'create_attendance_session', 'update_attendance_session', 'delete_attendance_session',
        'open_session', 'close_session', 'decide_late_attendance', 'override_attendance', 'cr_stats',
                'reapply_cr_application', 'decide_device_change',
        -- student
                                'student_stats', 'student_course_summary', 'session_distance', 'list_student_sessions',
        -- everyone
                'accept_privacy_notice',
        -- profile photos (also used by storage security rules)
        'set_my_photo', 'can_read_photo', 'can_upload_photo'
      ])
  loop
    execute format('grant execute on function %s to authenticated', r.signature);
  end loop;
end $$;

-- Check: this lists what signed-in users can call. Expect 25 rows once all migrations are applied.
select p.proname as callable_by_signed_in_users
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and has_function_privilege('authenticated', p.oid, 'execute')
order by 1;
