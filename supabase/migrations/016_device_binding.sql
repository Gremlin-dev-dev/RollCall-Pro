-- =====================================================================
-- RollCall Pro 016: device binding with passkeys
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- After it runs, attendance can ONLY be submitted through the "passkey"
-- Edge Function, which checks the student's registered device.
-- Last query: both columns must say false.
-- =====================================================================

do $$ begin
  create type public.device_status as enum ('active', 'pending', 'revoked', 'rejected');
exception when duplicate_object then null; end $$;

create table if not exists public.student_devices (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  credential_id text not null unique,
  public_key text not null,
  counter bigint not null default 0,
  transports text[],
  label text check (label is null or char_length(label) <= 80),
  status public.device_status not null,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
-- One approved device per student, and one waiting request at a time.
create unique index if not exists student_devices_one_active on public.student_devices (student_id) where status = 'active';
create unique index if not exists student_devices_one_pending on public.student_devices (student_id) where status = 'pending';
create index if not exists student_devices_student_idx on public.student_devices (student_id, created_at desc);

create table if not exists public.webauthn_challenges (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles (id) on delete cascade,
  challenge text not null,
  purpose text not null check (purpose in ('register', 'authenticate')),
  created_at timestamptz not null default now()
);
create index if not exists webauthn_challenges_lookup on public.webauthn_challenges (student_id, purpose, created_at desc);

alter table public.student_devices enable row level security;
alter table public.webauthn_challenges enable row level security;

revoke all on public.student_devices from anon, authenticated;
revoke all on public.webauthn_challenges from anon, authenticated;
grant all on public.student_devices to service_role;
grant all on public.webauthn_challenges to service_role;

-- Clients may read only the harmless columns. The public key and credential id stay private.
grant select (id, student_id, label, status, last_used_at, decided_at, created_at) on public.student_devices to authenticated;
drop policy if exists student_devices_select on public.student_devices;
create policy student_devices_select on public.student_devices for select to authenticated using (
  student_id = (select auth.uid())
  or public.cr_can_see_student(student_id)
  or (select public.is_admin())
);

-- A CR approves or rejects a student's device change request.
create or replace function public.decide_device_change(p_device_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_class uuid := public.my_class_id();
  v_d public.student_devices;
begin
  if v_class is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select d.* into v_d from public.student_devices d
    join public.student_memberships m on m.student_id = d.student_id
    where d.id = p_device_id and m.class_group_id = v_class and d.status = 'pending'
    for update of d;
  if not found then
    raise exception 'Request not found';
  end if;

  if p_approve then
    -- the old device stops working first (only one approved device at a time)
    update public.student_devices set status = 'revoked', decided_by = v_uid, decided_at = now()
      where student_id = v_d.student_id and status = 'active';
    update public.student_devices set status = 'active', decided_by = v_uid, decided_at = now()
      where id = v_d.id;
  else
    update public.student_devices set status = 'rejected', decided_by = v_uid, decided_at = now()
      where id = v_d.id;
  end if;

  perform public.notify(v_d.student_id, 'account_updated',
    case when p_approve then 'New device approved' else 'Device request rejected' end,
    case when p_approve then 'Your class representative approved your new device. Your old device no longer works for attendance.'
         else 'Your class representative did not approve your device change request.' end,
    '{}'::jsonb);
  perform public.log_activity(v_uid, case when p_approve then 'device_change_approved' else 'device_change_rejected' end,
    jsonb_build_object('device_id', v_d.id, 'student_id', v_d.student_id));
end $$;

grant execute on function public.decide_device_change(uuid, boolean) to authenticated;

-- The attendance check, now run for an explicit student by the Edge Function AFTER the passkey is verified.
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

revoke execute on function public.submit_attendance_for(uuid, uuid, text, text, double precision, double precision, double precision) from public, anon, authenticated;
grant execute on function public.submit_attendance_for(uuid, uuid, text, text, double precision, double precision, double precision) to service_role;

-- The old direct route is closed: the browser can no longer submit attendance without the device check.
revoke execute on function public.submit_attendance(uuid, text, text, double precision, double precision, double precision) from public, anon, authenticated;

-- Check: both columns must say false.
select
  has_function_privilege('authenticated', 'public.submit_attendance(uuid, text, text, double precision, double precision, double precision)', 'execute') as signed_in_can_bypass,
  has_function_privilege('authenticated', 'public.submit_attendance_for(uuid, uuid, text, text, double precision, double precision, double precision)', 'execute') as signed_in_can_submit_for_others;
