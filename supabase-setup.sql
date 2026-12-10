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

create table if not exists public.side_a_profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null check (username ~ '^[a-z0-9_]{3,20}$'),
  updated_at timestamptz not null default now()
);

create unique index if not exists side_a_profiles_username_lower_key
  on public.side_a_profiles (lower(username));

insert into public.side_a_profiles (user_id, username)
select users.id, lower(trim(users.raw_user_meta_data ->> 'username'))
from auth.users as users
where lower(trim(coalesce(users.raw_user_meta_data ->> 'username', ''))) ~ '^[a-z0-9_]{3,20}$'
on conflict do nothing;

create or replace function public.side_a_email_for_username(requested_username text)
returns text
language sql
security definer
set search_path = public, auth
as $$
  select users.email
  from public.side_a_profiles as profiles
  join auth.users as users on users.id = profiles.user_id
  where lower(profiles.username) = lower(trim(requested_username))
  limit 1;
$$;

revoke all on function public.side_a_email_for_username(text) from public;
grant execute on function public.side_a_email_for_username(text) to anon, authenticated;

alter table public.side_a_profiles enable row level security;
revoke all on table public.side_a_profiles from anon, authenticated;

create or replace function public.sync_side_a_username()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  normalized_username text;
begin
  if tg_op = 'UPDATE' and new.raw_user_meta_data is not distinct from old.raw_user_meta_data then
    return new;
  end if;

  normalized_username := lower(trim(coalesce(new.raw_user_meta_data ->> 'username', '')));
  if normalized_username = '' then
    if tg_op = 'UPDATE' and trim(coalesce(old.raw_user_meta_data ->> 'username', '')) = '' then
      return new;
    end if;
    raise exception using errcode = '22023', message = 'A username is required.';
  end if;
  if normalized_username !~ '^[a-z0-9_]{3,20}$' then
    raise exception using errcode = '22023', message = 'Username must use 3–20 letters, numbers, or underscores.';
  end if;

  insert into public.side_a_profiles (user_id, username)
  values (new.id, normalized_username)
  on conflict (user_id) do update
    set username = excluded.username,
        updated_at = now();
  return new;
exception when unique_violation then
  raise exception using errcode = '23505', message = 'That username is already taken.';
end;
$$;

drop trigger if exists side_a_sync_username on auth.users;
create trigger side_a_sync_username
  after insert or update on auth.users
  for each row execute function public.sync_side_a_username();
