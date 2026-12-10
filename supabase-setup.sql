create table if not exists public.side_a_collections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  albums jsonb not null default '[]'::jsonb,
  artists jsonb not null default '[]'::jsonb,
  shelf_rows jsonb,
  updated_at timestamptz not null default now()
);

alter table public.side_a_collections
  add column if not exists artists jsonb not null default '[]'::jsonb;

alter table public.side_a_collections
  add column if not exists shelf_rows jsonb;

alter table public.side_a_collections enable row level security;

revoke all on table public.side_a_collections from anon, authenticated;
grant select, insert, update, delete on table public.side_a_collections to authenticated;

drop policy if exists "Users can read their own Side A collection" on public.side_a_collections;
create policy "Users can read their own Side A collection"
  on public.side_a_collections for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can create their own Side A collection" on public.side_a_collections;
create policy "Users can create their own Side A collection"
  on public.side_a_collections for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own Side A collection" on public.side_a_collections;
create policy "Users can update their own Side A collection"
  on public.side_a_collections for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own Side A collection" on public.side_a_collections;
create policy "Users can delete their own Side A collection"
  on public.side_a_collections for delete to authenticated
  using ((select auth.uid()) = user_id);
