-- =====================================================================
-- RollCall Pro 004: business workflows (SECURITY DEFINER functions + triggers)
-- Every function checks the caller's role itself and uses a fixed search_path.
-- Run after 003. Run in: SQL Editor.
-- =====================================================================

-- ---------- Triggers: notifications on new rows ----------
create function public.on_cr_application_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
  v_admin uuid;
begin
  select p.full_name into v_name from public.profiles p where p.id = new.applicant_id;
  for v_admin in select p.id from public.profiles p where p.role = 'admin' loop
    perform public.notify(v_admin, 'cr_application_submitted', 'New CR application',
      v_name || ' has applied to become a class representative.',
      jsonb_build_object('application_id', new.id));
  end loop;
  perform public.log_activity(new.applicant_id, 'cr_application_submitted',
    jsonb_build_object('application_id', new.id));
  return new;
end $$;

create trigger cr_applications_created after insert on public.cr_applications
  for each row execute function public.on_cr_application_created();

create function public.on_membership_created() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cr uuid;
  v_name text;
begin
  select g.cr_id into v_cr from public.class_groups g where g.id = new.class_group_id;
  select p.full_name into v_name from public.profiles p where p.id = new.student_id;
  perform public.notify(v_cr, 'student_membership_requested', 'New student request',
    v_name || ' has registered with your class code and is awaiting verification.',
    jsonb_build_object('membership_id', new.id));
  perform public.log_activity(new.student_id, 'student_registered',
    jsonb_build_object('class_group_id', new.class_group_id));
  return new;
end $$;

create trigger student_memberships_created after insert on public.student_memberships
  for each row execute function public.on_membership_created();

-- ---------- Registration (Edge Functions only, via service role) ----------
create function public.register_cr_applicant(
  p_user_id uuid, p_full_name text, p_email text, p_official_id text,
  p_department text, p_programme text, p_level text, p_academic_session text, p_semester text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_app uuid;
  v_constraint text;
begin
  insert into public.profiles (id, role, status, full_name, email, matric_number,
                               department, programme, level, academic_session, semester)
  values (p_user_id, null, 'pending', p_full_name, p_email, p_official_id,
          p_department, p_programme, p_level, p_academic_session, p_semester);
  insert into public.cr_applications (applicant_id) values (p_user_id) returning id into v_app;
  return v_app;
exception when unique_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint = 'profiles_matric_uidx' then
    raise exception 'MATRIC_TAKEN';
  elsif v_constraint = 'profiles_email_uidx' then
    raise exception 'EMAIL_TAKEN';
  end if;
  raise exception 'ACCOUNT_EXISTS';
end $$;

create function public.register_student(
  p_user_id uuid, p_full_name text, p_matric text, p_class_group_id uuid
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_membership uuid;
  v_constraint text;
begin
  insert into public.profiles (id, role, status, full_name, matric_number)
  values (p_user_id, 'student', 'active', p_full_name, p_matric);
  insert into public.student_memberships (student_id, class_group_id)
  values (p_user_id, p_class_group_id) returning id into v_membership;
  return v_membership;
exception when unique_violation then
  get stacked diagnostics v_constraint = constraint_name;
  if v_constraint = 'profiles_matric_uidx' then
    raise exception 'MATRIC_TAKEN';
  end if;
  raise exception 'ACCOUNT_EXISTS';
end $$;

-- ---------- Administrator: CR applications and accounts ----------
create function public.review_cr_application(
  p_application_id uuid, p_approve boolean, p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_app public.cr_applications;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;

  select * into v_app from public.cr_applications a where a.id = p_application_id for update;
  if not found then
    raise exception 'Application not found';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'This application has already been reviewed';
  end if;

  if p_approve then
    update public.cr_applications
      set status = 'approved', reviewed_by = v_uid, reviewed_at = now(), rejection_reason = null
      where id = v_app.id;
    update public.profiles set role = 'cr', status = 'active' where id = v_app.applicant_id;
    perform public.notify(v_app.applicant_id, 'cr_application_approved', 'Application approved',
      'Your class representative application was approved. You can now set up your class.',
      jsonb_build_object('application_id', v_app.id));
    perform public.log_activity(v_uid, 'cr_application_approved',
      jsonb_build_object('application_id', v_app.id, 'applicant_id', v_app.applicant_id));
  else
    if v_reason is null then
      raise exception 'A rejection reason is required';
    end if;
    update public.cr_applications
      set status = 'rejected', reviewed_by = v_uid, reviewed_at = now(), rejection_reason = left(v_reason, 500)
      where id = v_app.id;
    update public.profiles set status = 'rejected' where id = v_app.applicant_id;
    perform public.notify(v_app.applicant_id, 'cr_application_rejected', 'Application rejected',
      left(v_reason, 500), jsonb_build_object('application_id', v_app.id));
    perform public.log_activity(v_uid, 'cr_application_rejected',
      jsonb_build_object('application_id', v_app.id, 'applicant_id', v_app.applicant_id));
  end if;
end $$;

create function public.set_cr_account_status(p_cr_id uuid, p_status public.account_status) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Status must be active or suspended';
  end if;
  update public.profiles set status = p_status where id = p_cr_id and role = 'cr';
  if not found then
    raise exception 'Class representative not found';
  end if;
  perform public.notify(p_cr_id, 'account_updated',
    case when p_status = 'suspended' then 'Account suspended' else 'Account reactivated' end,
    case when p_status = 'suspended'
         then 'Your class representative account has been suspended by the administrator.'
         else 'Your class representative account has been reactivated.' end,
    '{}'::jsonb);
  perform public.log_activity(v_uid, 'cr_account_' || p_status::text, jsonb_build_object('cr_id', p_cr_id));
end $$;

-- ---------- CR: class group, registration code, student verification ----------
create function public.create_class_group(
  p_name text, p_department text, p_programme text, p_level text,
  p_academic_session text, p_semester text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
  v_code text;
begin
  if public.my_role() is distinct from 'cr' then
    raise exception 'Only an approved class representative can create a class group' using errcode = '42501';
  end if;
  if exists (select 1 from public.class_groups g where g.cr_id = v_uid) then
    raise exception 'You already manage a class group';
  end if;

  insert into public.class_groups (cr_id, name, department, programme, level, academic_session, semester)
  values (v_uid, btrim(p_name), btrim(p_department), btrim(p_programme), btrim(p_level),
          btrim(p_academic_session), btrim(p_semester))
  returning id into v_id;

  v_code := public.generate_class_code();
  insert into public.class_codes (class_group_id, code, code_hash)
  values (v_id, v_code, public.hash_class_code(v_code));

  perform public.log_activity(v_uid, 'class_group_created', jsonb_build_object('class_group_id', v_id));
  return v_id;
end $$;

create function public.regenerate_class_code() returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_class uuid := public.my_class_id();
  v_code text;
begin
  if v_class is null then
    raise exception 'You do not manage a class group' using errcode = '42501';
  end if;
  v_code := public.generate_class_code();
  update public.class_codes
    set code = v_code, code_hash = public.hash_class_code(v_code), rotated_at = now()
    where class_group_id = v_class;
  perform public.log_activity((select auth.uid()), 'class_code_regenerated',
    jsonb_build_object('class_group_id', v_class));
  return v_code;
end $$;

create function public.decide_membership(p_membership_id uuid, p_verify boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_class_id();
  v_m public.student_memberships;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_m from public.student_memberships m
    where m.id = p_membership_id and m.class_group_id = v_class for update;
  if not found then
    raise exception 'Student request not found';
  end if;

  update public.student_memberships
    set status = case when p_verify then 'verified'::public.membership_status
                      else 'rejected'::public.membership_status end,
        decided_by = v_uid, decided_at = now()
    where id = v_m.id;

  perform public.notify(v_m.student_id, 'student_membership_decided',
    case when p_verify then 'Membership verified' else 'Membership rejected' end,
    case when p_verify then 'Your class representative verified your registration. You can now mark attendance.'
         else 'Your class representative did not verify your registration.' end,
    jsonb_build_object('membership_id', v_m.id));
  perform public.log_activity(v_uid, case when p_verify then 'student_verified' else 'student_rejected' end,
    jsonb_build_object('membership_id', v_m.id, 'student_id', v_m.student_id));
end $$;

-- ---------- CR: attendance sessions ----------
create function public.create_attendance_session(
  p_course_id uuid, p_title text, p_description text, p_session_date date,
  p_starts_at timestamptz, p_ends_at timestamptz, p_method public.attendance_method,
  p_ref_lat double precision, p_ref_lng double precision, p_radius_m integer,
  p_late_extension_minutes integer, p_max_accuracy_m integer default 100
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

  insert into public.attendance_sessions (
    class_group_id, course_id, title, description, session_date, starts_at, ends_at, method,
    ref_lat, ref_lng, radius_m, max_accuracy_m, late_extension_minutes, created_by
  ) values (
    v_class, p_course_id, btrim(p_title), nullif(btrim(coalesce(p_description, '')), ''),
    p_session_date, p_starts_at, p_ends_at, p_method,
    p_ref_lat, p_ref_lng, p_radius_m, p_max_accuracy_m, p_late_extension_minutes, v_uid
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

create function public.open_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_class uuid := public.my_class_id();
  v_s public.attendance_sessions;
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
    raise exception 'Only a scheduled session can be opened';
  end if;
  if now() > v_s.ends_at + make_interval(mins => v_s.late_extension_minutes) then
    raise exception 'The attendance window for this session has already ended';
  end if;

  update public.attendance_sessions set status = 'open', opened_at = now() where id = v_s.id;

  insert into public.notifications (user_id, type, title, body, data)
  select m.student_id, 'attendance_session_opened'::public.notification_type,
         'Attendance is open', v_s.title || ' is now open for attendance.',
         jsonb_build_object('session_id', v_s.id)
  from public.student_memberships m
  where m.class_group_id = v_class and m.status = 'verified';

  perform public.log_activity((select auth.uid()), 'attendance_session_opened',
    jsonb_build_object('session_id', v_s.id));
end $$;

-- Closing finalizes the session: verified students without a submission become absent.
-- Late submissions stay "late_pending" until the CR decides.
create function public.close_session(p_session_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_class uuid := public.my_class_id();
  v_s public.attendance_sessions;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_s from public.attendance_sessions s
    where s.id = p_session_id and s.class_group_id = v_class for update;
  if not found then
    raise exception 'Session not found';
  end if;
  if v_s.status <> 'open' then
    raise exception 'Only an open session can be closed';
  end if;

  update public.attendance_sessions set status = 'closed', closed_at = now() where id = v_s.id;

  insert into public.attendance_records (session_id, student_id, class_group_id, status)
  select v_s.id, m.student_id, v_s.class_group_id, 'absent'::public.attendance_status
  from public.student_memberships m
  where m.class_group_id = v_s.class_group_id and m.status = 'verified'
    and not exists (select 1 from public.attendance_records r
                    where r.session_id = v_s.id and r.student_id = m.student_id)
  on conflict (session_id, student_id) do nothing;

  insert into public.notifications (user_id, type, title, body, data)
  select m.student_id, 'attendance_session_closed'::public.notification_type,
         'Attendance closed', v_s.title || ' has been closed.',
         jsonb_build_object('session_id', v_s.id)
  from public.student_memberships m
  where m.class_group_id = v_class and m.status = 'verified';

  perform public.log_activity((select auth.uid()), 'attendance_session_closed',
    jsonb_build_object('session_id', v_s.id));
end $$;

create function public.decide_late_attendance(p_record_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_class_id();
  v_r public.attendance_records;
  v_title text;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select * into v_r from public.attendance_records r
    where r.id = p_record_id and r.class_group_id = v_class for update;
  if not found then
    raise exception 'Record not found';
  end if;
  if v_r.status <> 'late_pending' then
    raise exception 'This submission is not awaiting review';
  end if;

  update public.attendance_records
    set status = case when p_accept then 'present_late'::public.attendance_status
                      else 'rejected'::public.attendance_status end,
        decided_by = v_uid, decided_at = now()
    where id = v_r.id;

  select s.title into v_title from public.attendance_sessions s where s.id = v_r.session_id;
  perform public.notify(v_r.student_id, 'late_attendance_decided',
    case when p_accept then 'Late attendance accepted' else 'Late attendance rejected' end,
    'Your late submission for ' || v_title || case when p_accept then ' was accepted.' else ' was rejected.' end,
    jsonb_build_object('record_id', v_r.id, 'session_id', v_r.session_id));
  perform public.log_activity(v_uid, case when p_accept then 'late_attendance_accepted' else 'late_attendance_rejected' end,
    jsonb_build_object('record_id', v_r.id));
end $$;

-- ---------- Student: submit attendance (all validation happens here, on the server) ----------
create function public.attendance_fail(p_code text, p_message text) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('ok', false, 'code', p_code, 'message', p_message)
$$;

create function public.submit_attendance(
  p_session_id uuid, p_pin text, p_qr_token text,
  p_lat double precision, p_lng double precision, p_accuracy double precision
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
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

  v_class := public.my_student_class_id();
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

  -- Credentials first, so nobody learns anything about the location rules without them.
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
  if v_dist > v_s.radius_m then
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

-- ---------- Dashboard statistics (computed from real rows) ----------
create function public.admin_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total_crs', (select count(*) from public.profiles where role = 'cr'),
    'pending_applications', (select count(*) from public.cr_applications where status = 'pending'),
    'approved_crs', (select count(*) from public.profiles where role = 'cr' and status = 'active'),
    'suspended_crs', (select count(*) from public.profiles where role = 'cr' and status = 'suspended'),
    'class_groups', (select count(*) from public.class_groups),
    'students', (select count(*) from public.profiles where role = 'student')
  );
end $$;

create function public.cr_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_class uuid := public.my_class_id();
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'total_students', (select count(*) from public.student_memberships where class_group_id = v_class and status = 'verified'),
    'pending_verification', (select count(*) from public.student_memberships where class_group_id = v_class and status = 'pending'),
    'total_courses', (select count(*) from public.courses where class_group_id = v_class),
    'attendance_sessions', (select count(*) from public.attendance_sessions where class_group_id = v_class),
    'pending_late', (select count(*) from public.attendance_records where class_group_id = v_class and status = 'late_pending')
  );
end $$;

create function public.student_stats() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_student_class_id();
  v_graded bigint;
  v_accepted bigint;
begin
  if v_uid is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if v_class is null then
    return jsonb_build_object('registered_courses', 0, 'attendance_rate', null);
  end if;
  select count(*) filter (where r.status in ('present', 'present_late', 'rejected', 'absent')),
         count(*) filter (where r.status in ('present', 'present_late'))
    into v_graded, v_accepted
  from public.attendance_records r where r.student_id = v_uid;
  return jsonb_build_object(
    'registered_courses', (select count(*) from public.courses where class_group_id = v_class and status = 'active'),
    'attendance_rate', case when v_graded = 0 then null else round(100.0 * v_accepted / v_graded, 1) end
  );
end $$;

create function public.student_course_summary()
returns table (course_id uuid, course_code text, course_title text, course_semester text,
               sessions_total bigint, sessions_accepted bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_student_class_id();
begin
  if v_class is null then
    return;
  end if;
  return query
  select c.id, c.code, c.title, c.semester,
         count(r.id) filter (where r.status in ('present', 'present_late', 'rejected', 'absent')),
         count(r.id) filter (where r.status in ('present', 'present_late'))
  from public.courses c
  left join public.attendance_sessions s on s.course_id = c.id
  left join public.attendance_records r on r.session_id = s.id and r.student_id = v_uid
  where c.class_group_id = v_class and c.status = 'active'
  group by c.id, c.code, c.title, c.semester
  order by c.code;
end $$;

-- ---------- Execute permissions ----------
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
-- Edge Functions only (service role):
grant execute on function public.register_cr_applicant(uuid, text, text, text, text, text, text, text, text) to service_role;
grant execute on function public.register_student(uuid, text, text, uuid) to service_role;
