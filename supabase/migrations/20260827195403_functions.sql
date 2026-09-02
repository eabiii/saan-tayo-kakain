-- SECURITY DEFINER surface. PLAN.md §4.
--
-- Both functions take a session id and derive everything else. They must
-- never accept user ids or place ids from the client: that turns a narrow
-- escalation into an arbitrary-write primitive with a friendly name.

-- ── Arrival ────────────────────────────────────────────────────────────────
-- Writes a Visit for every Participant who submitted. Idempotent: calling it
-- twice does not double a history.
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
  -- Caller must be the Host of this Session. Derived, never passed in.
  if not exists (
    select 1 from sessions
    where id = p_session_id and host_id = auth.uid()
  ) then
    raise exception 'not the host of this session';
  end if;

  select place_id into v_place_id
  from picks where session_id = p_session_id and rank = 0;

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

-- ── Already Tried ──────────────────────────────────────────────────────────
-- Counts, never rows. "4 of you have eaten here" — never a roster of names.
--
-- Known and accepted: in a two-person Session, "1 of you has eaten here"
-- identifies the other person by arithmetic. See PLAN.md §10.
create or replace function already_tried_counts(p_session_id uuid)
returns table (place_id uuid, tried_count int)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select v.place_id, count(distinct v.user_id)::int
  from visits v
  where v.user_id in (
    select p.user_id from participants p where p.session_id = p_session_id
  )
  and exists (
    select 1 from participants me
    where me.session_id = p_session_id and me.user_id = auth.uid()
  )
  group by v.place_id;
$$;

-- ── Corpus radius query ────────────────────────────────────────────────────
-- Candidate Places within Reach of a Session's centre. PostGIS does the
-- distance; the scoring is done in lib/domain, framework-free.
create or replace function candidates_for_session(p_session_id uuid)
returns table (
  id uuid, google_place_id text, name text,
  lat double precision, lng double precision, distance_m double precision,
  cuisines text[], price_band int, rating numeric, rating_count int,
  is_full_meal boolean, is_quick_service boolean, dietary_conflicts text[]
)
language sql
stable
security definer
set search_path = public, extensions
as $$
  select pl.id, pl.google_place_id, pl.name,
         st_y(pl.geog::geometry), st_x(pl.geog::geometry),
         st_distance(pl.geog, s.center),
         pl.cuisines, pl.price_band, pl.rating, pl.rating_count,
         pl.is_full_meal, pl.is_quick_service, pl.dietary_conflicts
  from sessions s
  join places pl on st_dwithin(pl.geog, s.center, s.radius_m)
  where s.id = p_session_id
    and (s.host_id = auth.uid() or is_participant(s.id))
  order by st_distance(pl.geog, s.center);
$$;

revoke all on function confirm_arrival(uuid) from public;
revoke all on function already_tried_counts(uuid) from public;
revoke all on function candidates_for_session(uuid) from public;
grant execute on function confirm_arrival(uuid) to authenticated;
grant execute on function already_tried_counts(uuid) to authenticated;
grant execute on function candidates_for_session(uuid) to authenticated;
