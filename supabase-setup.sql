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
  show_username_in_recently_rated boolean not null default false,
  show_track_ratings_in_recently_rated boolean not null default true,
  show_rated_releases_in_recently_rated boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.side_a_profiles
  add column if not exists show_username_in_recently_rated boolean not null default false;

alter table public.side_a_profiles
  add column if not exists show_track_ratings_in_recently_rated boolean not null default true;

alter table public.side_a_profiles
  add column if not exists show_rated_releases_in_recently_rated boolean not null default true;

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
    having count(*) >= 1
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
    having count(*) >= 1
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

create or replace function public.side_a_recently_rated_releases(requested_limit integer default 20)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with shelf_releases as (
    select collections.user_id, collections.updated_at, album.value as release
    from public.side_a_collections as collections
    left join public.side_a_profiles as privacy on privacy.user_id = collections.user_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(collections.albums) = 'array' then collections.albums else '[]'::jsonb end
    ) as album(value)
    where (auth.uid() is null or collections.user_id <> auth.uid())
      and coalesce(privacy.show_rated_releases_in_recently_rated, true)
  ),
  track_rows as (
    select releases.user_id,
      releases.updated_at,
      releases.release ->> 'id' as release_id,
      coalesce(releases.release ->> 'title', releases.release ->> 'name', 'Untitled release') as title,
      coalesce(releases.release ->> 'artist', 'Unknown artist') as artist,
      coalesce(releases.release ->> 'artwork', '') as artwork,
      coalesce(releases.release ->> 'type', 'ALBUM') as release_type,
      track.ordinality,
      case
        when coalesce(track.value ->> 'name', '') <> '' then
          lower(regexp_replace(coalesce(track.value ->> 'artist', releases.release ->> 'artist', ''), '[^[:alnum:]]', '', 'g'))
            || ':' || lower(regexp_replace(track.value ->> 'name', '[^[:alnum:]]', '', 'g'))
        else 'unmatched:' || coalesce(releases.release ->> 'id', '') || ':' || coalesce(track.value ->> 'id', track.ordinality::text)
      end as track_key,
      case
        when coalesce(track.value ->> 'rating', '') ~ '^[0-9]+([.][0-9]+)?$'
        then (track.value ->> 'rating')::numeric
        else null
      end as rating,
      case
        when coalesce(track.value ->> 'ratedAt', '') ~ '^[0-9]+([.][0-9]+)?$'
        then to_timestamp((track.value ->> 'ratedAt')::double precision / 1000.0)
        else null
      end as rated_at
    from shelf_releases as releases
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(releases.release -> 'tracks') = 'array' then releases.release -> 'tracks' else '[]'::jsonb end
    ) with ordinality as track(value, ordinality)
    where coalesce(releases.release ->> 'id', '') <> ''
  ),
  unique_tracks as (
    select distinct on (user_id, release_id, track_key)
      user_id, updated_at, release_id, title, artist, artwork, release_type, track_key, rating, rated_at
    from track_rows
    order by user_id, release_id, track_key, ordinality
  ),
  per_user_releases as (
    select user_id, release_id,
      max(title) as title,
      max(artist) as artist,
      max(artwork) as artwork,
      max(release_type) as release_type,
      avg(rating) filter (where rating between 1 and 10) as average,
      count(*)::integer as total_tracks,
      count(*) filter (where rating between 1 and 10)::integer as rated_tracks,
      max(rated_at) as last_rated_at
    from unique_tracks
    group by user_id, release_id
    having count(*) > 0
      and count(*) filter (where rating between 1 and 10)::numeric / count(*) >= 0.75
  ),
  contributors as (
    select releases.*,
      profiles.username,
      coalesce(profiles.show_username_in_recently_rated, true) as show_username
    from per_user_releases as releases
    left join public.side_a_profiles as profiles on profiles.user_id = releases.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'rating_key', md5(user_id::text || ':' || release_id || ':' || extract(epoch from last_rated_at)::text),
    'release_id', release_id,
    'title', title,
    'artist', artist,
    'artwork', artwork,
    'type', release_type,
    'average', round(average, 2),
    'listener_count', 1,
    'rated_tracks', rated_tracks,
    'total_tracks', total_tracks,
    'last_rated_at', last_rated_at,
    'usernames', case when show_username and username is not null and username <> '' then jsonb_build_array(username) else '[]'::jsonb end
  ) order by last_rated_at desc, release_id, user_id), '[]'::jsonb)
  from (
    select * from contributors
    order by last_rated_at desc, release_id, user_id
    limit greatest(1, least(coalesce(requested_limit, 20), 20))
  ) as recent;
$$;

revoke all on function public.side_a_recently_rated_releases(integer) from public;
grant execute on function public.side_a_recently_rated_releases(integer) to anon, authenticated;

drop function if exists public.side_a_recently_rated_release_details(text, integer);
drop function if exists public.side_a_recently_rated_release_details(text, text, integer);
drop function if exists public.side_a_recently_rated_release_details(integer, text, text);

create or replace function public.side_a_recently_rated_release_details(requested_limit integer, requested_rating_key text, requested_release_id text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with shelf_releases as (
    select collections.user_id, collections.updated_at, album.value as release
    from public.side_a_collections as collections
    left join public.side_a_profiles as privacy on privacy.user_id = collections.user_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(collections.albums) = 'array' then collections.albums else '[]'::jsonb end
    ) as album(value)
    where coalesce(album.value ->> 'id', '') = requested_release_id
      and coalesce(privacy.show_rated_releases_in_recently_rated, true)
      and (auth.uid() is null or collections.user_id <> auth.uid())
  ),
  track_rows as (
    select releases.user_id,
      releases.updated_at,
      releases.release ->> 'id' as release_id,
      coalesce(releases.release ->> 'title', releases.release ->> 'name', 'Untitled release') as title,
      coalesce(releases.release ->> 'artist', 'Unknown artist') as artist,
      coalesce(releases.release ->> 'artwork', '') as artwork,
      coalesce(releases.release ->> 'type', 'ALBUM') as release_type,
      track.ordinality,
      coalesce(track.value ->> 'name', '') as track_name,
      case
        when coalesce(track.value ->> 'name', '') <> '' then
          lower(regexp_replace(coalesce(track.value ->> 'artist', releases.release ->> 'artist', ''), '[^[:alnum:]]', '', 'g'))
            || ':' || lower(regexp_replace(track.value ->> 'name', '[^[:alnum:]]', '', 'g'))
        else 'unmatched:' || coalesce(releases.release ->> 'id', '') || ':' || coalesce(track.value ->> 'id', track.ordinality::text)
      end as track_key,
      case
        when coalesce(track.value ->> 'rating', '') ~ '^[0-9]+([.][0-9]+)?$'
        then (track.value ->> 'rating')::numeric
        else null
      end as rating,
      case
        when coalesce(track.value ->> 'ratedAt', '') ~ '^[0-9]+([.][0-9]+)?$'
        then to_timestamp((track.value ->> 'ratedAt')::double precision / 1000.0)
        else null
      end as rated_at
    from shelf_releases as releases
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(releases.release -> 'tracks') = 'array' then releases.release -> 'tracks' else '[]'::jsonb end
    ) with ordinality as track(value, ordinality)
  ),
  unique_tracks as (
    select distinct on (user_id, release_id, track_key)
      user_id, updated_at, release_id, title, artist, artwork, release_type, ordinality, track_name, track_key, rating, rated_at
    from track_rows
    order by user_id, release_id, track_key, ordinality
  ),
  qualifying_releases as (
    select user_id, release_id,
      max(title) as title,
      max(artist) as artist,
      max(artwork) as artwork,
      max(release_type) as release_type,
      avg(rating) filter (where rating between 1 and 10) as average,
      count(*)::integer as total_tracks,
      count(*) filter (where rating between 1 and 10)::integer as rated_tracks,
      greatest(coalesce(max(rated_at), '-infinity'::timestamptz), max(updated_at)) as last_rated_at
    from unique_tracks
    group by user_id, release_id
    having count(*) > 0
      and count(*) filter (where rating between 1 and 10)::numeric / count(*) >= 0.75
  ),
  visible_contributors as (
    select qualifying.*, profiles.username,
      coalesce(profiles.show_username_in_recently_rated, true) as show_username,
      coalesce(profiles.show_track_ratings_in_recently_rated, true) as show_track_ratings
    from qualifying_releases as qualifying
    join public.side_a_profiles as profiles on profiles.user_id = qualifying.user_id
    where (auth.uid() is null or qualifying.user_id <> auth.uid())
      and md5(qualifying.user_id::text || ':' || qualifying.release_id || ':' || extract(epoch from qualifying.last_rated_at)::text) = requested_rating_key
  ),
  contributor_details as (
    select contributors.*,
      coalesce(track_data.tracks, '[]'::jsonb) as tracks
    from visible_contributors as contributors
    left join lateral (
      select jsonb_agg(jsonb_build_object('name', track_name, 'rating', rating) order by ordinality) as tracks
      from unique_tracks as tracks
      where tracks.user_id = contributors.user_id
        and tracks.release_id = contributors.release_id
        and contributors.show_track_ratings
        and tracks.rating between 1 and 10
    ) as track_data on true
    order by contributors.last_rated_at desc
    limit greatest(1, least(coalesce(requested_limit, 30), 60))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'username', case when show_username then username else null end,
    'average', round(average, 2),
    'rated_tracks', rated_tracks,
    'total_tracks', total_tracks,
    'last_rated_at', last_rated_at,
    'tracks', tracks
  ) order by last_rated_at desc), '[]'::jsonb)
  from contributor_details;
$$;

revoke all on function public.side_a_recently_rated_release_details(integer, text, text) from public;
grant execute on function public.side_a_recently_rated_release_details(integer, text, text) to anon, authenticated;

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

grant select (user_id, username, show_username_in_recently_rated, show_track_ratings_in_recently_rated, show_rated_releases_in_recently_rated) on table public.side_a_profiles to authenticated;
grant update (username, show_username_in_recently_rated, show_track_ratings_in_recently_rated, show_rated_releases_in_recently_rated) on table public.side_a_profiles to authenticated;

drop view if exists public.side_a_public_usernames;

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
