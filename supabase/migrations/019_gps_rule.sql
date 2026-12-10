-- =====================================================================
-- RollCall Pro 019: smarter GPS rule
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- Rule: a student is inside the area when
--       (distance to the venue) minus (the phone's reported accuracy, at most 50 m) is within the radius.
-- This stops honest students being rejected only because indoor GPS drifts, without letting anyone far away in.
-- Last query: should list the 4-argument session_distance function.
-- =====================================================================

drop function if exists public.session_distance(uuid, double precision, double precision);

create or replace function public.session_distance(
  p_session_id uuid, p_lat double precision, p_lng double precision, p_accuracy double precision default null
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
    'within', (v_dist - least(coalesce(p_accuracy, 0), 50)) <= v_s.radius_m,
    'radius_m', v_s.radius_m,
    'max_accuracy_m', v_s.max_accuracy_m
  );
end $$;

grant execute on function public.session_distance(uuid, double precision, double precision, double precision) to authenticated;

create or replace function public.submit_attendance_for(
  p_student_id uuid, p_session_id uuid, p_pin text, p_qr_token text,
  p_lat double precision, p_lng double precision, p_accuracy double precision
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := p_student_id;
  v_class uuid;
  v_s public.attendance_sessions;
  v_cred public.session_credentials;
  v_now timestamptz := now();
  v_late boolean := false;
  v_fail integer;
  v_dist double precision;
  v_status public.attendance_status;
  v_rec uuid;
  v_cr uuid;
  v_name text;
begin
  if v_uid is null then
    return public.attendance_fail('not_authenticated', 'Please sign in again.');
  end if;

  select m.class_group_id into v_class
  from public.student_memberships m
  join public.profiles p on p.id = m.student_id
  where m.student_id = v_uid and m.status = 'verified' and p.role = 'student' and p.status = 'active';
  if v_class is null then
    return public.attendance_fail('not_member', 'Your class membership has not been verified yet.');
  end if;

  select * into v_s from public.attendance_sessions s where s.id = p_session_id and s.class_group_id = v_class;
  if not found then
    return public.attendance_fail('session_not_found', 'This attendance session is not available.');
  end if;
  if v_s.status <> 'open' then
    return public.attendance_fail('session_closed', 'This attendance session is not open.');
  end if;
  if exists (select 1 from public.attendance_records r where r.session_id = v_s.id and r.student_id = v_uid) then
    return public.attendance_fail('already_submitted', 'You have already submitted attendance for this session.');
  end if;

  select count(*) into v_fail from public.attendance_attempts a
    where a.session_id = v_s.id and a.student_id = v_uid and a.success = false
      and a.created_at > v_now - interval '15 minutes';
  if v_fail >= 5 then
    return public.attendance_fail('too_many_attempts', 'Too many incorrect attempts. Try again later or contact your class representative.');
  end if;

  if v_now < v_s.starts_at then
    return public.attendance_fail('not_started', 'This session has not started yet.');
  end if;
  if v_now > v_s.ends_at then
    if v_now <= v_s.ends_at + make_interval(mins => v_s.late_extension_minutes) then
      v_late := true;
    else
      return public.attendance_fail('window_ended', 'The attendance window for this session has ended.');
    end if;
  end if;

  select * into v_cred from public.session_credentials c where c.session_id = v_s.id;
  if (v_s.method in ('pin', 'qr_pin') and (p_pin is null or p_pin is distinct from v_cred.pin))
     or (v_s.method in ('qr', 'qr_pin') and (p_qr_token is null or p_qr_token is distinct from v_cred.qr_token)) then
    insert into public.attendance_attempts (session_id, student_id, success, reason)
      values (v_s.id, v_uid, false, 'invalid_credential');
    return public.attendance_fail('invalid_credential', 'The PIN or QR code is not valid.');
  end if;

  if p_lat is null or p_lng is null or p_accuracy is null
     or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    return public.attendance_fail('location_required', 'Your location is required to mark attendance.');
  end if;
  if p_accuracy > v_s.max_accuracy_m then
    return public.attendance_fail('poor_accuracy', 'Your GPS accuracy is too low. Move to an open area and try again.');
  end if;

  v_dist := 2 * 6371000 * asin(least(1, sqrt(
    power(sin(radians(p_lat - v_s.ref_lat) / 2), 2)
    + cos(radians(v_s.ref_lat)) * cos(radians(p_lat)) * power(sin(radians(p_lng - v_s.ref_lng) / 2), 2)
  )));
  -- The phone reports how sure it is (accuracy). Allow that much extra distance, but never more than 50 m.
  if v_dist - least(p_accuracy, 50) > v_s.radius_m then
    return public.attendance_fail('out_of_range', 'You are outside the allowed attendance area.');
  end if;

  v_status := case when v_late then 'late_pending'::public.attendance_status
                   else 'present'::public.attendance_status end;
  insert into public.attendance_records
    (session_id, student_id, class_group_id, status, submitted_at, lat, lng, accuracy_m, distance_m)
  values (v_s.id, v_uid, v_class, v_status, v_now, p_lat, p_lng, p_accuracy, v_dist)
  on conflict (session_id, student_id) do nothing
  returning id into v_rec;
  if v_rec is null then
    return public.attendance_fail('already_submitted', 'You have already submitted attendance for this session.');
  end if;

  insert into public.attendance_attempts (session_id, student_id, success) values (v_s.id, v_uid, true);

  if v_late then
    select g.cr_id into v_cr from public.class_groups g where g.id = v_class;
    select p.full_name into v_name from public.profiles p where p.id = v_uid;
    perform public.notify(v_cr, 'late_attendance_submitted', 'Late attendance to review',
      v_name || ' submitted late attendance for ' || v_s.title || '.',
      jsonb_build_object('record_id', v_rec, 'session_id', v_s.id));
  end if;

  return jsonb_build_object(
    'ok', true,
    'status', v_status::text,
    'message', case when v_late then 'Submitted late. Your class representative will review it.'
                    else 'Attendance recorded.' end
  );
end $$;

revoke execute on function public.submit_attendance_for(uuid, uuid, text, text, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.submit_attendance_for(uuid, uuid, text, text, double precision, double precision, double precision) to service_role;

select proname, pronargs from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and proname = 'session_distance';
