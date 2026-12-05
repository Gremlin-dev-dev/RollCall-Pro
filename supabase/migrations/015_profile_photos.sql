-- =====================================================================
-- RollCall Pro 015: student profile photos (private storage)
-- Run in: Supabase SQL Editor. Safe to run more than once.
-- Last query: should show one row for the bucket "profile-photos" with public = false.
-- =====================================================================

alter table public.profiles
  add column if not exists photo_path text,
  add column if not exists photo_updated_at timestamptz;

-- Private bucket: JPEG only, 512 KB at most (the app shrinks photos before upload).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos', 'profile-photos', false, 524288, array['image/jpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- A student may upload while their membership is NOT verified, or once if they have no photo yet.
create or replace function public.can_upload_photo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
                 where p.id = (select auth.uid()) and p.role = 'student' and p.status = 'active')
     and (
       not exists (select 1 from public.student_memberships m
                   where m.student_id = (select auth.uid()) and m.status = 'verified')
       or exists (select 1 from public.profiles p
                  where p.id = (select auth.uid()) and p.photo_path is null)
     )
$$;

-- Who may see a photo: its owner, the administrator, and the owner's class representative.
create or replace function public.can_read_photo(p_folder text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  if p_folder is null
     or p_folder !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  v_id := p_folder::uuid;
  return v_id = (select auth.uid()) or public.is_admin() or public.cr_can_see_student(v_id);
end $$;

drop policy if exists "profile photos: read" on storage.objects;
create policy "profile photos: read" on storage.objects for select to authenticated
  using (bucket_id = 'profile-photos' and public.can_read_photo((storage.foldername(name))[1]));

drop policy if exists "profile photos: upload own" on storage.objects;
create policy "profile photos: upload own" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile-photos'
              and name = (select auth.uid())::text || '/avatar.jpg'
              and public.can_upload_photo());

drop policy if exists "profile photos: replace own" on storage.objects;
create policy "profile photos: replace own" on storage.objects for update to authenticated
  using (bucket_id = 'profile-photos'
         and name = (select auth.uid())::text || '/avatar.jpg'
         and public.can_upload_photo())
  with check (bucket_id = 'profile-photos'
              and name = (select auth.uid())::text || '/avatar.jpg'
              and public.can_upload_photo());

-- After uploading the file, the student records it on their profile.
create or replace function public.set_my_photo(p_path text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if not public.can_upload_photo() then
    raise exception 'Your photo cannot be changed now';
  end if;
  if p_path is distinct from v_uid::text || '/avatar.jpg' then
    raise exception 'Invalid photo path';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'profile-photos' and o.name = p_path) then
    raise exception 'Upload the photo first';
  end if;
  update public.profiles set photo_path = p_path, photo_updated_at = now() where id = v_uid;
end $$;

grant execute on function public.can_upload_photo() to authenticated;
grant execute on function public.can_read_photo(text) to authenticated;
grant execute on function public.set_my_photo(text) to authenticated;

-- A CR can only verify a student who has uploaded a photo.
create or replace function public.decide_membership(p_membership_id uuid, p_verify boolean) returns void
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
  if p_verify and not exists (select 1 from public.profiles p
                              where p.id = v_m.student_id and p.photo_path is not null) then
    raise exception 'This student has not uploaded a profile photo yet';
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

-- Check: one row, public = false.
select id, public, file_size_limit from storage.buckets where id = 'profile-photos';
