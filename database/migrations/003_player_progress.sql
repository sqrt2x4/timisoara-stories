alter table public.profiles
  add column if not exists is_public boolean not null default false;

drop policy if exists "Authenticated users can view usernames" on public.profiles;
drop policy if exists "Users can view own or public profiles" on public.profiles;
create policy "Users can view own or public profiles"
  on public.profiles for select to authenticated
  using (auth.uid() = id or is_public);

create table if not exists public.player_challenge_completions (
  user_id uuid not null references auth.users(id) on delete cascade,
  challenge_id text not null,
  completed_at timestamptz not null default now(),
  primary key (user_id, challenge_id)
);

create table if not exists public.player_collected_fragments (
  user_id uuid not null references auth.users(id) on delete cascade,
  fragment_id text not null,
  collected_at timestamptz not null default now(),
  primary key (user_id, fragment_id)
);

alter table public.player_challenge_completions enable row level security;
alter table public.player_collected_fragments enable row level security;

drop policy if exists "Users can read their own challenge completions"
  on public.player_challenge_completions;
drop policy if exists "Users can read their own collected fragments"
  on public.player_collected_fragments;
create policy "Users can read their own challenge completions"
  on public.player_challenge_completions for select to authenticated
  using (auth.uid() = user_id);
create policy "Users can read their own collected fragments"
  on public.player_collected_fragments for select to authenticated
  using (auth.uid() = user_id);

revoke all on public.player_challenge_completions from anon, authenticated;
revoke all on public.player_collected_fragments from anon, authenticated;
grant select on public.player_challenge_completions to authenticated;
grant select on public.player_collected_fragments to authenticated;
grant all on public.player_challenge_completions to service_role;
grant all on public.player_collected_fragments to service_role;

create or replace function public.record_player_challenge_completion(
  p_user_id uuid,
  p_challenge_id text,
  p_location_challenge_ids text[],
  p_fragment_ids text[]
)
returns table (already_completed boolean, place_completed boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_rows integer;
  place_is_complete boolean;
begin
  insert into public.player_challenge_completions (user_id, challenge_id)
  values (p_user_id, p_challenge_id)
  on conflict (user_id, challenge_id) do nothing;
  get diagnostics inserted_rows = row_count;

  select cardinality(p_location_challenge_ids) > 0
    and not exists (
      select 1
      from unnest(p_location_challenge_ids) as required(challenge_id)
      where not exists (
        select 1
        from public.player_challenge_completions as completed
        where completed.user_id = p_user_id
          and completed.challenge_id = required.challenge_id
      )
    )
  into place_is_complete;

  if place_is_complete then
    insert into public.player_collected_fragments (user_id, fragment_id)
    select p_user_id, fragment_id
    from unnest(p_fragment_ids) as fragments(fragment_id)
    on conflict (user_id, fragment_id) do nothing;
  end if;

  return query select inserted_rows = 0, place_is_complete;
end;
$$;

revoke all on function public.record_player_challenge_completion(
  uuid, text, text[], text[]
) from public, anon, authenticated;
grant execute on function public.record_player_challenge_completion(
  uuid, text, text[], text[]
) to service_role;
