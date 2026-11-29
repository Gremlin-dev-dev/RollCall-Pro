-- =====================================================================
-- RollCall Pro 002: helper functions (identity, notifications, logging,
-- registration-code utilities, rate limiting)
-- Run after 001. Run in: SQL Editor.
-- =====================================================================

-- ---------- Identity helpers (SECURITY DEFINER: bypass RLS to avoid recursion) ----------
create function public.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.id = (select auth.uid()) and p.status = 'active'
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select p.role = 'admin' from public.profiles p
                   where p.id = (select auth.uid()) and p.status = 'active'), false)
$$;

-- The class group managed by the calling (active) CR, or NULL.
create function public.my_class_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select g.id from public.class_groups g
  join public.profiles p on p.id = g.cr_id
  where g.cr_id = (select auth.uid()) and p.role = 'cr' and p.status = 'active'
$$;

-- The class group of the calling student, only if verified by the CR, or NULL.
create function public.my_student_class_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select m.class_group_id from public.student_memberships m
  join public.profiles p on p.id = m.student_id
  where m.student_id = (select auth.uid()) and m.status = 'verified'
    and p.role = 'student' and p.status = 'active'
$$;

create function public.cr_can_see_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.student_memberships m
    where m.student_id = p_student and m.class_group_id = public.my_class_id()
  )
$$;

create function public.is_my_cr(p_profile uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.class_groups g
    where g.cr_id = p_profile and g.id = public.my_student_class_id()
  )
$$;

-- ---------- Notifications and activity log (internal only; not callable by clients) ----------
create function public.notify(
  p_user uuid, p_type public.notification_type, p_title text,
  p_body text default null, p_data jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, type, title, body, data)
  values (p_user, p_type, p_title, p_body, coalesce(p_data, '{}'::jsonb));
$$;

create function public.log_activity(p_actor uuid, p_event text, p_details jsonb default '{}'::jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into public.activity_logs (actor_id, event, details)
  values (p_actor, p_event, coalesce(p_details, '{}'::jsonb));
$$;

-- ---------- Registration code utilities ----------
-- 10 characters from an unambiguous 32-character alphabet, formatted XXXXX-XXXXX.
create function public.generate_class_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(10);
  result text := '';
  i int;
begin
  for i in 0..9 loop
    result := result || substr(alphabet, (get_byte(bytes, i) % 32) + 1, 1);
    if i = 4 then result := result || '-'; end if;
  end loop;
  return result;
end $$;

create function public.hash_class_code(p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(extensions.digest(upper(regexp_replace(coalesce(p_code, ''), '[\s-]', '', 'g')), 'sha256'), 'hex')
$$;

-- Edge Functions only (service role): resolve a typed code to a class group id.
create function public.lookup_class_by_code(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select c.class_group_id from public.class_codes c
  where c.code_hash = public.hash_class_code(p_code)
$$;

-- ---------- Rate limiting (Edge Functions only) ----------
create function public.check_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from public.rate_limit_events where created_at < now() - interval '1 day';
  select count(*) into v_count from public.rate_limit_events
  where bucket = p_bucket and created_at > now() - make_interval(secs => p_window_seconds);
  if v_count >= p_max then
    return false;
  end if;
  insert into public.rate_limit_events (bucket) values (p_bucket);
  return true;
end $$;

-- ---------- Execute permissions ----------
-- Callable by signed-in clients (used inside RLS policies / queries):
grant execute on function public.my_role() to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.my_class_id() to authenticated;
grant execute on function public.my_student_class_id() to authenticated;
grant execute on function public.cr_can_see_student(uuid) to authenticated;
grant execute on function public.is_my_cr(uuid) to authenticated;
-- Internal only (called by other SECURITY DEFINER functions / triggers):
grant execute on function public.notify(uuid, public.notification_type, text, text, jsonb) to service_role;
grant execute on function public.log_activity(uuid, text, jsonb) to service_role;
grant execute on function public.generate_class_code() to service_role;
grant execute on function public.hash_class_code(text) to service_role;
-- Edge Functions only:
grant execute on function public.lookup_class_by_code(text) to service_role;
grant execute on function public.check_rate_limit(text, integer, integer) to service_role;
