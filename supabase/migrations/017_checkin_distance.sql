-- =====================================================================
-- RollCall Pro 017: live distance on the check-in screen
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- The venue's coordinates are NEVER sent to the phone. The server works out
-- the distance, rounds it to 10 m, and limits how often it can be asked.
-- Last query: should list radius_m and max_accuracy_m.
-- =====================================================================

-- Students may now see the radius and the accuracy limit (not the venue's coordinates).
create or replace view public.student_sessions as
select s.id, s.course_id, c.code as course_code, c.title as course_title,
       s.title, s.description, s.session_date, s.starts_at, s.ends_at,
       s.method, s.late_extension_minutes, s.status, s.opened_at, s.closed_at,
       s.venue, s.radius_m, s.max_accuracy_m
from public.attendance_sessions s
join public.courses c on c.id = s.course_id
where s.class_group_id = public.my_student_class_id();

create or replace function public.session_distance(
  p_session_id uuid, p_lat double precision, p_lng double precision
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_student_class_id();
  v_s public.attendance_sessions;
  v_dist double precision;
begin
  if v_uid is null or v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'Invalid location';
  end if;
  if not public.check_rate_limit('distance:' || v_uid::text, 40, 600) then
    raise exception 'Too many location checks. Please wait a few minutes.';
  end if;

  select * into v_s from public.attendance_sessions s
    where s.id = p_session_id and s.class_group_id = v_class and s.status = 'open';
  if not found then
    raise exception 'Session not found';
  end if;

  v_dist := 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(p_lat - v_s.ref_lat) / 2), 2)
    + cos(radians(v_s.ref_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - v_s.ref_lng) / 2), 2)
  )));

  return jsonb_build_object(
    'distance_m', case when v_dist > 5000 then null else round(v_dist / 10) * 10 end,
    'far', v_dist > 5000,
    'within', v_dist <= v_s.radius_m,
    'radius_m', v_s.radius_m,
    'max_accuracy_m', v_s.max_accuracy_m
  );
end $$;

grant execute on function public.session_distance(uuid, double precision, double precision) to authenticated;

select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'student_sessions' and column_name in ('radius_m', 'max_accuracy_m');
