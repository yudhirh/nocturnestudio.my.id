-- Legacy pilot-gallery schema only. Do not run against the current Supabase project:
-- this file replaces is_nocturne_admin() with a check against the pilot allowlist,
-- while the current project uses public.admin_users and is_active.

create table if not exists public.nocturne_pilot_gallery_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.nocturne_pilot_gallery (
  id uuid primary key default gen_random_uuid(),
  image_url text not null
    check (length(image_url) <= 2048 and image_url ~ '^https://'),
  created_at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users (id)
);

create or replace function public.is_nocturne_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
  select 1
  from public.nocturne_pilot_gallery_admins as admins
  where admins.user_id = auth.uid()
  );
$function$;

revoke all on function public.is_nocturne_admin() from public, anon;
grant execute on function public.is_nocturne_admin() to authenticated;

create index if not exists nocturne_pilot_gallery_created_at_idx
  on public.nocturne_pilot_gallery (created_at desc);

alter table public.nocturne_pilot_gallery_admins enable row level security;
alter table public.nocturne_pilot_gallery enable row level security;

drop policy if exists "Admins can read their own allowlist entry"
  on public.nocturne_pilot_gallery_admins;
create policy "Admins can read their own allowlist entry"
  on public.nocturne_pilot_gallery_admins
  for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Anyone can view pilot gallery images"
  on public.nocturne_pilot_gallery;
create policy "Anyone can view pilot gallery images"
  on public.nocturne_pilot_gallery
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Listed admins can add pilot gallery images"
  on public.nocturne_pilot_gallery;
create policy "Listed admins can add pilot gallery images"
  on public.nocturne_pilot_gallery
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (
      select 1
      from public.nocturne_pilot_gallery_admins as admins
      where admins.user_id = (select auth.uid())
    )
  );

revoke all on public.nocturne_pilot_gallery from anon, authenticated;
grant select (id, image_url, created_at)
  on public.nocturne_pilot_gallery to anon, authenticated;
grant insert (image_url) on public.nocturne_pilot_gallery to authenticated;

revoke all on public.nocturne_pilot_gallery_admins from anon, authenticated;
grant select on public.nocturne_pilot_gallery_admins to authenticated;
