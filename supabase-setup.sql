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

revoke all on function public.side_a_email_for_username(text) from public, anon, authenticated;
grant execute on function public.side_a_email_for_username(text) to service_role;

create or replace function public.side_a_community_ratings_for_user(requested_user_id uuid, requested_release_ids text[] default '{}', requested_artist_ids text[] default '{}')
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with other_users_editions as (
    select collections.user_id, edition.value as edition
    from public.side_a_collections as collections
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(collections.albums) = 'array' then collections.albums else '[]'::jsonb end
    ) as album(value)
    cross join lateral (
      select album.value as value
      union all
      select related.value
      from jsonb_array_elements(
        case when jsonb_typeof(album.value -> 'relatedEditions') = 'array' then album.value -> 'relatedEditions' else '[]'::jsonb end
      ) as related(value)
    ) as edition
    where requested_user_id is not null
      and collections.user_id <> requested_user_id
      and (
        edition.value ->> 'id' = any(coalesce(requested_release_ids, '{}'::text[]))
        or edition.value ->> 'artistId' = any(coalesce(requested_artist_ids, '{}'::text[]))
      )
  ),
  rated_tracks as (
    select editions.user_id,
      editions.edition ->> 'id' as release_id,
      editions.edition ->> 'artistId' as artist_id,
      lower(regexp_replace(coalesce(track.value ->> 'artist', editions.edition ->> 'artist', ''), '[^[:alnum:]]', '', 'g'))
        || ':' || lower(regexp_replace(coalesce(track.value ->> 'name', ''), '[^[:alnum:]]', '', 'g')) as track_key,
      case
        when coalesce(track.value ->> 'rating', '') ~ '^[0-9]+([.][0-9]+)?$'
        then (track.value ->> 'rating')::numeric
        else null
      end as rating
    from other_users_editions as editions
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(editions.edition -> 'tracks') = 'array' then editions.edition -> 'tracks' else '[]'::jsonb end
    ) as track(value)
    where coalesce(track.value ->> 'name', '') <> ''
  ),
  valid_rated_tracks as (
    select * from rated_tracks where rating between 1 and 10
  ),
  unique_release_tracks as (
    select user_id, release_id, track_key, avg(rating) as rating
    from valid_rated_tracks
    where release_id = any(coalesce(requested_release_ids, '{}'::text[]))
    group by user_id, release_id, track_key
  ),
  per_user_release as (
    select user_id, release_id, avg(rating) as average
    from unique_release_tracks
    group by user_id, release_id
  ),
  community_releases as (
    select release_id, round(avg(average), 2) as average, count(*) as users
    from per_user_release
    group by release_id
    having count(*) >= 3
  ),
  unique_artist_tracks as (
    select user_id, artist_id, track_key, avg(rating) as rating
    from valid_rated_tracks
    where artist_id = any(coalesce(requested_artist_ids, '{}'::text[]))
    group by user_id, artist_id, track_key
  ),
  per_user_artist as (
    select user_id, artist_id, avg(rating) as average
    from unique_artist_tracks
    group by user_id, artist_id
  ),
  community_artists as (
    select artist_id, round(avg(average), 2) as average, count(*) as users
    from per_user_artist
    group by artist_id
    having count(*) >= 3
  )
  select jsonb_build_object(
    'releases', coalesce((
      select jsonb_object_agg(release_id, jsonb_build_object('average', average, 'users', users))
      from community_releases
    ), '{}'::jsonb),
    'artists', coalesce((
      select jsonb_object_agg(artist_id, jsonb_build_object('average', average, 'users', users))
      from community_artists
    ), '{}'::jsonb)
  );
$$;

revoke all on function public.side_a_community_ratings_for_user(uuid, text[], text[]) from public, anon, authenticated;
grant execute on function public.side_a_community_ratings_for_user(uuid, text[], text[]) to service_role;

create or replace function public.side_a_community_ratings(requested_release_ids text[] default '{}', requested_artist_ids text[] default '{}')
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.side_a_community_ratings_for_user(auth.uid(), requested_release_ids, requested_artist_ids);
$$;

revoke all on function public.side_a_community_ratings(text[], text[]) from public, anon;
grant execute on function public.side_a_community_ratings(text[], text[]) to authenticated;

alter table public.side_a_profiles enable row level security;
revoke all on table public.side_a_profiles from public, anon, authenticated;

drop policy if exists "Profiles visible only to owner" on public.side_a_profiles;
create policy "Profiles visible only to owner"
  on public.side_a_profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users update their own profile" on public.side_a_profiles;
create policy "Users update their own profile"
  on public.side_a_profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select (user_id, username) on table public.side_a_profiles to authenticated;
grant update (username) on table public.side_a_profiles to authenticated;

create or replace view public.side_a_public_usernames
  with (security_barrier = true)
  as select username || '' as username from public.side_a_profiles;
revoke all on public.side_a_public_usernames from public, anon, authenticated;
grant select on public.side_a_public_usernames to anon, authenticated;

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

revoke all on function public.sync_side_a_username() from public, anon, authenticated;
