-- Run once in Supabase, after setup.sql: SQL Editor > New query > paste > Run.
-- It is safe to run again: it never deletes your projects.

-- 1. Where projects are stored. "rows" holds the text of each row,
--    and "done" holds the numbers of the finished rows (the first row is 1).
create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  notes text not null default '',
  rows text[] not null default '{}' check (cardinality(rows) <= 2000),
  done integer[] not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists projects_user_id on public.projects (user_id);

-- 2. Access rules: signed-in people can reach only their own projects.
alter table public.projects enable row level security;
revoke all on public.projects from anon;
grant select, insert, update, delete on public.projects to authenticated;

drop policy if exists "Own projects only" on public.projects;
create policy "Own projects only" on public.projects
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 3. Marks one row, without disturbing rows marked on another device.
create or replace function public.set_row_done(project uuid, row_number integer, is_done boolean)
returns integer[]
language sql security invoker set search_path = ''
as $$
  update public.projects
  set done = case when is_done
    then array_append(array_remove(done, row_number), row_number)
    else array_remove(done, row_number) end
  where id = project and row_number between 1 and cardinality(rows)
  returning done;
$$;
revoke execute on function public.set_row_done(uuid, integer, boolean) from public, anon;
grant execute on function public.set_row_done(uuid, integer, boolean) to authenticated;
