-- =====================================================================
-- RollCall Pro 014: venue for attendance sessions (for example "LT3")
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- Last query: should list the column "venue" in student_sessions.
-- =====================================================================

alter table public.attendance_sessions
  add column if not exists venue text
  check (venue is null or char_length(btrim(venue)) between 1 and 80);

-- Replace create_attendance_session (adds p_venue).
drop function if exists public.create_attendance_session(uuid, text, text, date, timestamptz, timestamptz, public.attendance_method, double precision, double precision, integer, integer, integer);

create function public.create_attendance_session(
  p_course_id uuid, p_title text, p_description text, p_session_date date,
  p_starts_at timestamptz, p_ends_at timestamptz, p_method public.attendance_method,
  p_ref_lat double precision, p_ref_lng double precision, p_radius_m integer,
  p_late_extension_minutes integer, p_max_accuracy_m integer default 100,
  p_venue text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_class_id();
  v_id uuid;
  v_pin text;
  v_qr text;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.courses c
                 where c.id = p_course_id and c.class_group_id = v_class and c.status = 'active') then
    raise exception 'Choose an active course from your class';
  end if;
  if p_ends_at <= p_starts_at then
    raise exception 'The end time must be after the start time';
  end if;
  if char_length(btrim(coalesce(p_venue, ''))) > 80 then
    raise exception 'The venue name is too long (80 characters at most)';
  end if;

  insert into public.attendance_sessions (
    class_group_id, course_id, title, description, session_date, starts_at, ends_at, method,
    ref_lat, ref_lng, radius_m, max_accuracy_m, late_extension_minutes, venue, created_by
  ) values (
    v_class, p_course_id, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
    p_session_date, p_starts_at, p_ends_at, p_method,
    p_ref_lat, p_ref_lng, p_radius_m, p_max_accuracy_m, p_late_extension_minutes,
    nullif(btrim(coalesce(p_venue, '')), ''), v_uid
  ) returning id into v_id;

  if p_method in ('pin', 'qr_pin') then
    v_pin := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  end if;
  if p_method in ('qr', 'qr_pin') then
    v_qr := encode(extensions.gen_random_bytes(16), 'hex');
  end if;
  insert into public.session_credentials (session_id, pin, qr_token) values (v_id, v_pin, v_qr);

  perform public.log_activity(v_uid, 'attendance_session_created',
    jsonb_build_object('session_id', v_id, 'class_group_id', v_class));
  return v_id;
end $$;

-- Replace update_attendance_session (adds p_venue).
drop function if exists public.update_attendance_session(uuid, uuid, text, text, date, timestamptz, timestamptz, public.attendance_method, double precision, double precision, integer, integer);

create function public.update_attendance_session(
  p_session_id uuid, p_course_id uuid, p_title text, p_description text, p_session_date date,
  p_starts_at timestamptz, p_ends_at timestamptz, p_method public.attendance_method,
  p_ref_lat double precision, p_ref_lng double precision, p_radius_m integer, p_late_extension_minutes integer,
  p_venue text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_class uuid := public.my_class_id();
  v_s public.attendance_sessions;
  v_pin text;
  v_qr text;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_s from public.attendance_sessions s
    where s.id = p_session_id and s.class_group_id = v_class for update;
  if not found then
    raise exception 'Session not found';
  end if;
  if v_s.status <> 'scheduled' then
    raise exception 'Only a session that has not opened yet can be edited';
  end if;
  if not exists (select 1 from public.courses c
                 where c.id = p_course_id and c.class_group_id = v_class and c.status = 'active') then
    raise exception 'Choose an active course from your class';
  end if;
  if p_ends_at <= p_starts_at then
    raise exception 'The end time must be after the start time';
  end if;
  if char_length(btrim(coalesce(p_venue, ''))) > 80 then
    raise exception 'The venue name is too long (80 characters at most)';
  end if;

  update public.attendance_sessions set
    course_id = p_course_id,
    title = btrim(p_title),
    description = nullif(btrim(coalesce(p_description, '')), ''),
    session_date = p_session_date,
    starts_at = p_starts_at,
    ends_at = p_ends_at,
    method = p_method,
    ref_lat = p_ref_lat,
    ref_lng = p_ref_lng,
    radius_m = p_radius_m,
    late_extension_minutes = p_late_extension_minutes,
    venue = nullif(btrim(coalesce(p_venue, '')), '')
  where id = v_s.id;

  -- Fresh credentials that match the (possibly changed) method.
  if p_method in ('pin', 'qr_pin') then
    v_pin := lpad((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint % 1000000)::text, 6, '0');
  end if;
  if p_method in ('qr', 'qr_pin') then
    v_qr := encode(extensions.gen_random_bytes(16), 'hex');
  end if;
  insert into public.session_credentials (session_id, pin, qr_token) values (v_s.id, v_pin, v_qr)
  on conflict (session_id) do update set pin = excluded.pin, qr_token = excluded.qr_token;

  perform public.log_activity((select auth.uid()), 'attendance_session_edited', jsonb_build_object('session_id', v_s.id));
end $$;

grant execute on function public.create_attendance_session(uuid, text, text, date, timestamptz, timestamptz, public.attendance_method, double precision, double precision, integer, integer, integer, text) to authenticated;
grant execute on function public.update_attendance_session(uuid, uuid, text, text, date, timestamptz, timestamptz, public.attendance_method, double precision, double precision, integer, integer, text) to authenticated;

-- Students read sessions through this view: add the venue (new column goes last).
create or replace view public.student_sessions as
select s.id, s.course_id, c.code as course_code, c.title as course_title,
       s.title, s.description, s.session_date, s.starts_at, s.ends_at,
       s.method, s.late_extension_minutes, s.status, s.opened_at, s.closed_at,
       s.venue
from public.attendance_sessions s
join public.courses c on c.id = s.course_id
where s.class_group_id = public.my_student_class_id();

-- Check: should list "venue".
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'student_sessions' and column_name = 'venue';
