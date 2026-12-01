-- ---------- Privacy consent ----------
alter table public.profiles
  add column if not exists consent_version text,
  add column if not exists consent_accepted_at timestamptz;

create or replace function public.accept_privacy_notice(p_version text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_version is null or char_length(p_version) > 40 then
    raise exception 'Invalid version';
  end if;
  update public.profiles
    set consent_version = p_version, consent_accepted_at = now()
    where id = v_uid;
  if not found then
    raise exception 'Profile not found';
  end if;
end $$;

grant execute on function public.accept_privacy_notice(text) to authenticated;

-- ---------- Rejected CRs can reapply (max 3 times) ----------
alter table public.cr_applications
  add column if not exists resubmissions integer not null default 0;

create or replace function public.reapply_cr_application(
  p_full_name text, p_official_id text, p_department text, p_programme text,
  p_level text, p_academic_session text, p_semester text
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_p public.profiles;
  v_app public.cr_applications;
  v_admin uuid;
begin
  if v_uid is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_full_name, ''))) < 2
     or char_length(btrim(coalesce(p_official_id, ''))) < 3
     or char_length(btrim(coalesce(p_department, ''))) < 2
     or char_length(btrim(coalesce(p_programme, ''))) < 2
     or char_length(btrim(coalesce(p_level, ''))) < 1
     or char_length(btrim(coalesce(p_academic_session, ''))) < 3
     or char_length(btrim(coalesce(p_semester, ''))) < 1 then
    raise exception 'Please complete every field';
  end if;

  select * into v_p from public.profiles p where p.id = v_uid for update;
  if not found or v_p.role is not null or v_p.status <> 'rejected' then
    raise exception 'Only a rejected application can be resubmitted';
  end if;
  select * into v_app from public.cr_applications a where a.applicant_id = v_uid for update;
  if not found or v_app.status <> 'rejected' then
    raise exception 'Only a rejected application can be resubmitted';
  end if;
  if v_app.resubmissions >= 3 then
    raise exception 'You have reached the reapplication limit. Please contact the administrator.';
  end if;

  begin
    update public.profiles set
      full_name = p_full_name, matric_number = p_official_id, department = p_department,
      programme = p_programme, level = p_level, academic_session = p_academic_session,
      semester = p_semester, status = 'pending'
    where id = v_uid;
  exception when unique_violation then
    raise exception 'That matric / official ID is already registered';
  end;

  update public.cr_applications set
    status = 'pending', rejection_reason = null, reviewed_by = null, reviewed_at = null,
    created_at = now(), resubmissions = resubmissions + 1
  where id = v_app.id;

  for v_admin in select p.id from public.profiles p where p.role = 'admin' loop
    perform public.notify(v_admin, 'cr_application_submitted', 'CR application resubmitted',
      btrim(p_full_name) || ' corrected their details and applied again.',
      jsonb_build_object('application_id', v_app.id));
  end loop;
  perform public.log_activity(v_uid, 'cr_application_resubmitted', jsonb_build_object('application_id', v_app.id));
end $$;

grant execute on function public.reapply_cr_application(text, text, text, text, text, text, text) to authenticated;

-- ---------- Data retention ----------
create or replace function public.purge_old_data() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_locations bigint;
  v_logs bigint;
  v_attempts bigint;
begin
  update public.attendance_records
    set lat = null, lng = null, accuracy_m = null, distance_m = null
  where (lat is not null or lng is not null or accuracy_m is not null or distance_m is not null)
    and created_at < now() - interval '12 months';
  get diagnostics v_locations = row_count;

  delete from public.activity_logs where created_at < now() - interval '24 months';
  get diagnostics v_logs = row_count;

  delete from public.attendance_attempts where created_at < now() - interval '30 days';
  get diagnostics v_attempts = row_count;

  return jsonb_build_object('locations_cleared', v_locations, 'logs_deleted', v_logs, 'attempts_deleted', v_attempts);
end $$;

revoke execute on function public.purge_old_data() from public, anon, authenticated;
grant execute on function public.purge_old_data() to service_role;

select
  has_function_privilege('anon', 'public.purge_old_data()', 'execute') as anon_can_purge,
  has_function_privilege('anon', 'public.reapply_cr_application(text, text, text, text, text, text, text)', 'execute') as anon_can_reapply;
