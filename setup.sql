-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- It is safe to run again: it never deletes your stitches.

-- 1. Where stitches are stored. Each one belongs to the person who added it.
create table if not exists public.stitches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  abbr text not null default '' check (char_length(abbr) <= 20),
  notes text not null default '',
  link text not null default '',
  media_path text,
  media_type text,
  created_at timestamptz not null default now()
);
create index if not exists stitches_user_id on public.stitches (user_id);

-- 2. Access rules: signed-in people can reach only their own stitches.
alter table public.stitches enable row level security;
revoke all on public.stitches from anon;
grant select, insert, update, delete on public.stitches to authenticated;

drop policy if exists "Own stitches only" on public.stitches;
create policy "Own stitches only" on public.stitches
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. A private place for photos and videos, up to 50 MB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', false, 52428800, array['image/*', 'video/*'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- 4. Each person can reach only the folder named after their own user id.
drop policy if exists "Own media only" on storage.objects;
create policy "Own media only" on storage.objects
  for all to authenticated
  using (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = (select auth.uid())::text);
