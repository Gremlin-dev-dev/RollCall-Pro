-- =====================================================================
-- RollCall Pro 003: Row Level Security + table grants
-- Run after 002. Run in: SQL Editor.
-- Principle: clients READ through RLS; privileged WRITES go through the
-- SECURITY DEFINER functions in 004 or Edge Functions (service role).
-- =====================================================================

alter table public.profiles enable row level security;
alter table public.cr_applications enable row level security;
alter table public.class_groups enable row level security;
alter table public.class_codes enable row level security;
alter table public.student_memberships enable row level security;
alter table public.courses enable row level security;
alter table public.attendance_sessions enable row level security;
alter table public.session_credentials enable row level security;
alter table public.attendance_records enable row level security;
alter table public.attendance_attempts enable row level security;
alter table public.notifications enable row level security;
alter table public.activity_logs enable row level security;
alter table public.rate_limit_events enable row level security;

-- Start from zero for client roles, then grant the minimum.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

-- ---------- profiles ----------
grant select on public.profiles to authenticated;
grant update (full_name, department, programme, level, academic_session, semester) on public.profiles to authenticated;

create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or (select public.is_admin())
  or public.cr_can_see_student(id)
  or public.is_my_cr(id)
);
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------- cr_applications (read-only for clients) ----------
grant select on public.cr_applications to authenticated;
create policy cr_applications_select on public.cr_applications for select to authenticated using (
  applicant_id = (select auth.uid()) or (select public.is_admin())
);

-- ---------- class_groups ----------
grant select on public.class_groups to authenticated;
grant update (name, department, programme, level, academic_session, semester) on public.class_groups to authenticated;

create policy class_groups_select on public.class_groups for select to authenticated using (
  cr_id = (select auth.uid())
  or (select public.is_admin())
  or id in (select m.class_group_id from public.student_memberships m where m.student_id = (select auth.uid()))
);
create policy class_groups_update_own on public.class_groups for update to authenticated
  using (id = (select public.my_class_id()))
  with check (id = (select public.my_class_id()));

-- ---------- class_codes (owner CR only; code_hash column is NOT granted) ----------
grant select (class_group_id, code, rotated_at) on public.class_codes to authenticated;
create policy class_codes_select on public.class_codes for select to authenticated using (
  class_group_id = (select public.my_class_id())
);

-- ---------- student_memberships (read-only; decisions go through functions) ----------
grant select on public.student_memberships to authenticated;
create policy memberships_select on public.student_memberships for select to authenticated using (
  student_id = (select auth.uid())
  or class_group_id = (select public.my_class_id())
  or (select public.is_admin())
);

-- ---------- courses ----------
grant select on public.courses to authenticated;
grant insert (class_group_id, code, title, semester, description) on public.courses to authenticated;
grant update (code, title, semester, description, status) on public.courses to authenticated;

create policy courses_select on public.courses for select to authenticated using (
  class_group_id = (select public.my_class_id())
  or class_group_id = (select public.my_student_class_id())
  or (select public.is_admin())
);
create policy courses_insert on public.courses for insert to authenticated with check (
  class_group_id = (select public.my_class_id())
);
create policy courses_update on public.courses for update to authenticated
  using (class_group_id = (select public.my_class_id()))
  with check (class_group_id = (select public.my_class_id()));

-- ---------- attendance_sessions (CR read; writes via functions) ----------
grant select on public.attendance_sessions to authenticated;
create policy sessions_select on public.attendance_sessions for select to authenticated using (
  class_group_id = (select public.my_class_id())
);

-- Students read sessions through this view: it has no GPS reference point and no credentials.
-- (Runs with the owner's rights, so it filters by the caller's own class inside the view.)
create view public.student_sessions as
select s.id, s.course_id, c.code as course_code, c.title as course_title,
       s.title, s.description, s.session_date, s.starts_at, s.ends_at,
       s.method, s.late_extension_minutes, s.status, s.opened_at, s.closed_at
from public.attendance_sessions s
join public.courses c on c.id = s.course_id
where s.class_group_id = public.my_student_class_id();
grant select on public.student_sessions to authenticated;

-- ---------- session_credentials (CR of that class only) ----------
grant select on public.session_credentials to authenticated;
create policy credentials_select on public.session_credentials for select to authenticated using (
  session_id in (
    select s.id from public.attendance_sessions s
    where s.class_group_id = (select public.my_class_id())
  )
);

-- ---------- attendance_records (read-only; writes via functions) ----------
grant select on public.attendance_records to authenticated;
create policy records_select on public.attendance_records for select to authenticated using (
  student_id = (select auth.uid())
  or class_group_id = (select public.my_class_id())
);

-- ---------- attendance_attempts / rate_limit_events: no client access at all ----------

-- ---------- notifications ----------
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated using (
  user_id = (select auth.uid())
);
create policy notifications_mark_read on public.notifications for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ---------- activity_logs (admin only) ----------
grant select on public.activity_logs to authenticated;
create policy activity_select on public.activity_logs for select to authenticated using (
  (select public.is_admin())
);
