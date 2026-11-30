-- One shared "close this session" routine, used by the CR's Close button
-- and by the automatic timer.
create or replace function public.finalize_session(p_session_id uuid, p_auto boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_s public.attendance_sessions;
  v_cr uuid;
  v_absent integer := 0;
  v_late integer := 0;
begin
  select * into v_s from public.attendance_sessions s where s.id = p_session_id for update;
  if not found or v_s.status = 'closed' then
    return;
  end if;

  select g.cr_id into v_cr from public.class_groups g where g.id = v_s.class_group_id;

  -- Never opened: nobody could attend, so close it quietly and mark nobody absent.
  if v_s.status = 'scheduled' then
    update public.attendance_sessions set status = 'closed', closed_at = now() where id = v_s.id;
    perform public.notify(v_cr, 'attendance_session_closed', 'Session expired',
      v_s.title || ' was never opened, so it has been closed.',
      jsonb_build_object('session_id', v_s.id));
    perform public.log_activity(null, 'attendance_session_expired', jsonb_build_object('session_id', v_s.id));
    return;
  end if;

  update public.attendance_sessions set status = 'closed', closed_at = now() where id = v_s.id;

  -- Verified students without a submission become absent.
  insert into public.attendance_records (session_id, student_id, class_group_id, status)
  select v_s.id, m.student_id, v_s.class_group_id, 'absent'::public.attendance_status
  from public.student_memberships m
  where m.class_group_id = v_s.class_group_id and m.status = 'verified'
    and not exists (select 1 from public.attendance_records r
                    where r.session_id = v_s.id and r.student_id = m.student_id)
  on conflict (session_id, student_id) do nothing;
  get diagnostics v_absent = row_count;

  select count(*) into v_late from public.attendance_records r
  where r.session_id = v_s.id and r.status = 'late_pending';

  insert into public.notifications (user_id, type, title, body, data)
  select m.student_id, 'attendance_session_closed'::public.notification_type,
         'Attendance closed', v_s.title || ' has been closed.',
         jsonb_build_object('session_id', v_s.id)
  from public.student_memberships m
  where m.class_group_id = v_s.class_group_id and m.status = 'verified';

  if p_auto then
    perform public.notify(v_cr, 'attendance_session_closed', 'Session closed automatically',
      format('%s closed automatically: %s absent, %s late to review.', v_s.title, v_absent, v_late),
      jsonb_build_object('session_id', v_s.id));
    perform public.log_activity(null, 'attendance_session_auto_closed', jsonb_build_object('session_id', v_s.id));
  else
    perform public.log_activity((select auth.uid()), 'attendance_session_closed', jsonb_build_object('session_id', v_s.id));
  end if;
end $$;

-- The CR's manual Close button now uses the same routine.
create or replace function public.close_session(p_session_id uuid) returns void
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
  if v_status <> 'open' then
    raise exception 'Only an open session can be closed';
  end if;
  perform public.finalize_session(p_session_id, false);
end $$;

-- Closes every session whose attendance window (end time + late extension) has passed.
create or replace function public.auto_close_expired_sessions() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select s.id from public.attendance_sessions s
    where s.status in ('open', 'scheduled')
      and s.ends_at + make_interval(mins => s.late_extension_minutes) < now()
    order by s.ends_at
    limit 200
  loop
    perform public.finalize_session(v_id, true);
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- Internal only: nobody but the database itself may call these.
revoke execute on function public.finalize_session(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.auto_close_expired_sessions() from public, anon, authenticated;
grant execute on function public.finalize_session(uuid, boolean) to service_role;
grant execute on function public.auto_close_expired_sessions() to service_role;

-- Check: both columns must say false.
select
  has_function_privilege('anon', 'public.auto_close_expired_sessions()', 'execute') as anon_can_run,
  has_function_privilege('authenticated', 'public.finalize_session(uuid, boolean)', 'execute') as signed_in_can_run;
