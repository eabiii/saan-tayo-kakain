-- Expiry is computed from expires_at and stops changes to a Session; nothing is deleted.
drop policy participants_self_update on participants;
create policy participants_self_update on participants
  for update
  using (
    user_id = auth.uid()
    and exists (
      select 1 from sessions s
      where s.id = session_id and s.status = 'open' and s.expires_at > now()
    )
  )
  with check (user_id = auth.uid());

create or replace function advance_pick(p_session_id uuid)
returns int
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_current_rank int;
  v_next_rank int;
  v_expires_at timestamptz;
begin
  select current_pick_rank, expires_at into v_current_rank, v_expires_at
  from sessions
  where id = p_session_id and host_id = auth.uid()
  for update;

  if not found then
    raise exception 'not the host of this session';
  end if;

  if v_expires_at <= now() then
    raise exception 'session expired';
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
  v_expires_at timestamptz;
begin
  select expires_at into v_expires_at
  from sessions
  where id = p_session_id and host_id = auth.uid();

  if not found then
    raise exception 'not the host of this session';
  end if;

  if v_expires_at <= now() then
    raise exception 'session expired';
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
