-- =====================================================================
-- RollCall Pro 020: student session list as a locked-down function
-- (replaces the SECURITY DEFINER view that Supabase's scanner flags as CRITICAL)
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- It returns only the safe columns (never the venue's GPS point, PIN or QR secret),
-- and only for the signed-in student's own verified class.
-- Do NOT drop the old view until the new app code is live (see 021).
-- Last query: should list list_student_sessions.
-- =====================================================================
create or replace function public.list_student_sessions()
returns table (
  id uuid,
  course_id uuid,
  course_code text,
  course_title text,
  title text,
  description text,
  session_date date,
  starts_at timestamptz,
  ends_at timestamptz,
  method public.attendance_method,
  late_extension_minutes integer,
  status public.session_status,
  opened_at timestamptz,
  closed_at timestamptz,
  venue text,
  radius_m integer,
  max_accuracy_m integer
)
language sql stable security definer set search_path = '' as $$
  select s.id, s.course_id, c.code, c.title, s.title, s.description, s.session_date,
         s.starts_at, s.ends_at, s.method, s.late_extension_minutes, s.status,
         s.opened_at, s.closed_at, s.venue, s.radius_m, s.max_accuracy_m
  from public.attendance_sessions s
  join public.courses c on c.id = s.course_id
  where s.class_group_id = public.my_student_class_id()
$$;

revoke execute on function public.list_student_sessions() from public, anon, authenticated;
grant execute on function public.list_student_sessions() to authenticated;

select proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and proname = 'list_student_sessions';
