alter table public.attendance_records
  add column if not exists override_reason text
  check (override_reason is null or char_length(override_reason) <= 300);

-- CR changes one student's attendance for a session (reason required).
create or replace function public.override_attendance(
  p_session_id uuid, p_student_id uuid, p_status public.attendance_status, p_reason text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_class_id();
  v_s public.attendance_sessions;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_status not in ('present', 'present_late', 'rejected', 'absent') then
    raise exception 'Choose present, present (late), rejected or absent';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'A reason is required';
  end if;

  select * into v_s from public.attendance_sessions s
    where s.id = p_session_id and s.class_group_id = v_class;
  if not found then
    raise exception 'Session not found';
  end if;
  if v_s.status = 'scheduled' then
    raise exception 'Open the session before changing attendance';
  end if;
  if not exists (select 1 from public.student_memberships m
                 where m.student_id = p_student_id and m.class_group_id = v_class and m.status = 'verified') then
    raise exception 'That student is not a verified member of your class';
  end if;

  insert into public.attendance_records
    (session_id, student_id, class_group_id, status, decided_by, decided_at, override_reason)
  values (p_session_id, p_student_id, v_class, p_status, v_uid, now(), left(v_reason, 300))
  on conflict (session_id, student_id) do update
    set status = excluded.status,
        decided_by = excluded.decided_by,
        decided_at = excluded.decided_at,
        override_reason = excluded.override_reason;

  perform public.notify(p_student_id, 'account_updated', 'Attendance updated',
    'Your class representative updated your attendance for ' || v_s.title || '.',
    jsonb_build_object('session_id', p_session_id));
  perform public.log_activity(v_uid, 'attendance_overridden',
    jsonb_build_object('session_id', p_session_id, 'student_id', p_student_id, 'status', p_status::text));
end $$;

-- Edit a session that has NOT opened yet.
create or replace function public.update_attendance_session(
  p_session_id uuid, p_course_id uuid, p_title text, p_description text, p_session_date date,
  p_starts_at timestamptz, p_ends_at timestamptz, p_method public.attendance_method,
  p_ref_lat double precision, p_ref_lng double precision, p_radius_m integer, p_late_extension_minutes integer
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
    late_extension_minutes = p_late_extension_minutes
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

-- Delete a session that has NOT opened yet.
create or replace function public.delete_attendance_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_class uuid := public.my_class_id();
  v_status public.session_status;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select s.status into v_status from public.attendance_sessions s
    where s.id = p_session_id and s.class_group_id = v_class for update;
  if not found then
    raise exception 'Session not found';
  end if;
  if v_status <> 'scheduled' then
    raise exception 'Only a session that has not opened yet can be deleted';
  end if;
  delete from public.attendance_sessions where id = p_session_id;
  perform public.log_activity((select auth.uid()), 'attendance_session_deleted', jsonb_build_object('session_id', p_session_id));
end $$;

grant execute on function public.override_attendance(uuid, uuid, public.attendance_status, text) to authenticated;
grant execute on function public.update_attendance_session(uuid, uuid, text, text, date, timestamptz, timestamptz, public.attendance_method, double precision, double precision, integer, integer) to authenticated;
grant execute on function public.delete_attendance_session(uuid) to authenticated;
