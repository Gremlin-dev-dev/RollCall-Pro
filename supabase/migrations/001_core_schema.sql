-- =====================================================================
-- RollCall Pro 001: core schema (extensions, enums, tables, indexes)
-- Run in: Supabase Dashboard > SQL Editor > New query. Run as-is.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Lock down future objects: nothing is reachable by clients unless granted explicitly.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon, authenticated;

-- ---------- Enums ----------
create type public.app_role as enum ('admin', 'cr', 'student');
create type public.account_status as enum ('pending', 'active', 'suspended', 'rejected');
create type public.application_status as enum ('pending', 'approved', 'rejected');
create type public.membership_status as enum ('pending', 'verified', 'rejected');
create type public.course_status as enum ('active', 'archived');
create type public.attendance_method as enum ('qr', 'pin', 'qr_pin');
create type public.session_status as enum ('scheduled', 'open', 'closed');
create type public.attendance_status as enum ('present', 'late_pending', 'present_late', 'rejected', 'absent');
create type public.notification_type as enum (
  'cr_application_submitted', 'cr_application_approved', 'cr_application_rejected',
  'student_membership_requested', 'student_membership_decided',
  'attendance_session_opened', 'attendance_session_closed',
  'late_attendance_submitted', 'late_attendance_decided',
  'account_updated'
);

-- ---------- Shared trigger ----------
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- profiles ----------
-- role is NULL for a CR applicant until an administrator approves the application.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.app_role,
  status public.account_status not null default 'pending',
  full_name text not null check (char_length(btrim(full_name)) between 2 and 120),
  email text check (email is null or char_length(email) <= 254),
  matric_number text check (matric_number is null or char_length(btrim(matric_number)) between 3 and 40),
  matric_normalized text,
  department text check (department is null or char_length(department) <= 120),
  programme text check (programme is null or char_length(programme) <= 120),
  level text check (level is null or char_length(level) <= 40),
  academic_session text check (academic_session is null or char_length(academic_session) <= 40),
  semester text check (semester is null or char_length(semester) <= 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.profiles_normalize() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.full_name := btrim(new.full_name);
  if new.matric_number is not null then
    new.matric_number := btrim(new.matric_number);
    new.matric_normalized := regexp_replace(upper(new.matric_number), '\s+', '', 'g');
  else
    new.matric_normalized := null;
  end if;
  if new.email is not null then
    new.email := lower(btrim(new.email));
  end if;
  return new;
end $$;

create trigger profiles_normalize before insert or update on public.profiles
  for each row execute function public.profiles_normalize();
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

create unique index profiles_matric_uidx on public.profiles (matric_normalized) where matric_normalized is not null;
create unique index profiles_email_uidx on public.profiles (lower(email)) where email is not null;
-- Exactly one platform administrator can ever exist.
create unique index profiles_single_admin_uidx on public.profiles ((true)) where role = 'admin';
create index profiles_role_status_idx on public.profiles (role, status);

-- ---------- cr_applications ----------
create table public.cr_applications (
  id uuid primary key default gen_random_uuid(),
  applicant_id uuid not null unique references public.profiles (id) on delete cascade,
  status public.application_status not null default 'pending',
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index cr_applications_status_idx on public.cr_applications (status, created_at desc);

-- ---------- class_groups (one per CR) ----------
create table public.class_groups (
  id uuid primary key default gen_random_uuid(),
  cr_id uuid not null unique references public.profiles (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  department text not null check (char_length(btrim(department)) between 2 and 120),
  programme text not null check (char_length(btrim(programme)) between 2 and 120),
  level text not null check (char_length(btrim(level)) between 1 and 40),
  academic_session text not null check (char_length(btrim(academic_session)) between 3 and 40),
  semester text not null check (char_length(btrim(semester)) between 1 and 40),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger class_groups_touch before update on public.class_groups
  for each row execute function public.touch_updated_at();

-- ---------- class_codes (registration code; hash is never granted to clients) ----------
create table public.class_codes (
  class_group_id uuid primary key references public.class_groups (id) on delete cascade,
  code text not null,
  code_hash text not null,
  rotated_at timestamptz not null default now()
);
create unique index class_codes_hash_uidx on public.class_codes (code_hash);

-- ---------- student_memberships (a student belongs to exactly one class) ----------
create table public.student_memberships (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null unique references public.profiles (id) on delete cascade,
  class_group_id uuid not null references public.class_groups (id) on delete cascade,
  status public.membership_status not null default 'pending',
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index student_memberships_class_idx on public.student_memberships (class_group_id, status);

-- ---------- courses ----------
create table public.courses (
  id uuid primary key default gen_random_uuid(),
  class_group_id uuid not null references public.class_groups (id) on delete cascade,
  code text not null check (char_length(btrim(code)) between 2 and 20),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  semester text not null check (char_length(btrim(semester)) between 1 and 40),
  description text check (description is null or char_length(description) <= 1000),
  status public.course_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index courses_code_uidx on public.courses (class_group_id, upper(btrim(code)));
create trigger courses_touch before update on public.courses
  for each row execute function public.touch_updated_at();

-- ---------- attendance_sessions ----------
create table public.attendance_sessions (
  id uuid primary key default gen_random_uuid(),
  class_group_id uuid not null references public.class_groups (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete restrict,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  description text check (description is null or char_length(description) <= 1000),
  session_date date not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  method public.attendance_method not null,
  ref_lat double precision not null check (ref_lat between -90 and 90),
  ref_lng double precision not null check (ref_lng between -180 and 180),
  radius_m integer not null check (radius_m between 10 and 5000),
  max_accuracy_m integer not null default 100 check (max_accuracy_m between 5 and 500),
  late_extension_minutes integer not null default 0 check (late_extension_minutes between 0 and 60),
  status public.session_status not null default 'scheduled',
  opened_at timestamptz,
  closed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index attendance_sessions_class_idx on public.attendance_sessions (class_group_id, session_date desc);
create index attendance_sessions_course_idx on public.attendance_sessions (course_id);

-- ---------- session_credentials (PIN / QR secret; CR-only) ----------
create table public.session_credentials (
  session_id uuid primary key references public.attendance_sessions (id) on delete cascade,
  pin text check (pin is null or pin ~ '^[0-9]{6}$'),
  qr_token text,
  created_at timestamptz not null default now()
);

-- ---------- attendance_records ----------
create table public.attendance_records (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.attendance_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  class_group_id uuid not null references public.class_groups (id) on delete cascade,
  status public.attendance_status not null,
  submitted_at timestamptz,
  lat double precision,
  lng double precision,
  accuracy_m double precision,
  distance_m double precision,
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (session_id, student_id)
);
create index attendance_records_student_idx on public.attendance_records (student_id);
create index attendance_records_class_status_idx on public.attendance_records (class_group_id, status);

-- ---------- attendance_attempts (failed credential tracking for rate limiting) ----------
create table public.attendance_attempts (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.attendance_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  success boolean not null,
  reason text,
  created_at timestamptz not null default now()
);
create index attendance_attempts_lookup_idx on public.attendance_attempts (session_id, student_id, created_at desc);

-- ---------- notifications ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  title text not null check (char_length(title) <= 200),
  body text check (body is null or char_length(body) <= 1000),
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

-- ---------- activity_logs (admin-visible) ----------
create table public.activity_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  event text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_created_idx on public.activity_logs (created_at desc);

-- ---------- rate_limit_events (used by Edge Functions via service role) ----------
create table public.rate_limit_events (
  id bigint generated always as identity primary key,
  bucket text not null,
  created_at timestamptz not null default now()
);
create index rate_limit_events_lookup_idx on public.rate_limit_events (bucket, created_at desc);
