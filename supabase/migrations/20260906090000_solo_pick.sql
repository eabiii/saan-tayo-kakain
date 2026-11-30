-- Phase 2: active Pick state and single-attempt Google enrichment.
-- Re-roll and Arrival derive the active Place from the Session; neither accepts
-- a user id, rank, or Place id from the client.

alter table sessions
  add column current_pick_rank int check (current_pick_rank between 0 and 4),
  add column google_enrichment_attempted_at timestamptz;

create or replace function advance_pick(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_current_rank int;
  v_next_rank int;
begin
  select current_pick_rank into v_current_rank
  from sessions
  where id = p_session_id and host_id = auth.uid()
  for update;

  if not found then
    raise exception 'not the host of this session';
  end if;

  if v_current_rank is null then
    raise exception 'session has no active pick';
  end if;

  select min(rank) into v_next_rank
  from picks
  where session_id = p_session_id and rank > v_current_rank;

  if v_next_rank is null then
    raise exception 'no more picks';
  end if;

  update sessions
  set current_pick_rank = v_next_rank, status = 'picked'
  where id = p_session_id;

  return v_next_rank;
end;
$$;

create or replace function claim_google_enrichment(p_session_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_claimed boolean;
begin
  if not exists (
    select 1 from sessions
    where id = p_session_id and host_id = auth.uid()
  ) then
    raise exception 'not the host of this session';
  end if;

  update sessions
  set google_enrichment_attempted_at = now()
  where id = p_session_id
    and current_pick_rank is not null
    and google_enrichment_attempted_at is null
  returning true into v_claimed;

  return coalesce(v_claimed, false);
end;
$$;

create or replace function confirm_arrival(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_place_id uuid;
  v_written  int;
begin
  if not exists (
    select 1 from sessions
    where id = p_session_id and host_id = auth.uid()
  ) then
    raise exception 'not the host of this session';
  end if;

  select p.place_id into v_place_id
  from sessions s
  join picks p
    on p.session_id = s.id and p.rank = s.current_pick_rank
  where s.id = p_session_id;

  if v_place_id is null then
    raise exception 'session has no pick';
  end if;

  insert into visits (user_id, session_id, place_id)
  select p.user_id, p_session_id, v_place_id
  from participants p
  where p.session_id = p_session_id
    and p.submitted_at is not null
    and not exists (
      select 1 from visits v
      where v.user_id = p.user_id
        and v.session_id = p_session_id
        and v.place_id = v_place_id
    );

  get diagnostics v_written = row_count;
  update sessions set status = 'confirmed' where id = p_session_id;
  return v_written;
end;
$$;

revoke all on function advance_pick(uuid) from public;
revoke all on function claim_google_enrichment(uuid) from public;
grant execute on function advance_pick(uuid) to authenticated;
grant execute on function claim_google_enrichment(uuid) to authenticated;
