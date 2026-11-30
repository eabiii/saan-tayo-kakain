-- sessions.host_id is the Host's person id and is the same in every Session, so a member who
-- can read it can link the Host across Sessions and undo the salted lobby avatar. No token
-- reads it. The API derives Host-ness server-side with the service role, and RLS policies and
-- definer functions that mention host_id run as owner. A new column needs its own grant.
revoke select on sessions from anon, authenticated;
grant select (
  id, join_code, center, area_label, radius_m, expected_size, status,
  created_at, expires_at, current_pick_rank, google_enrichment_attempted_at
) on sessions to authenticated;

-- A policy subquery on sessions is checked against the caller's column grants, so the
-- participants insert policy asks a definer helper instead of reading host_id itself.
-- It takes only the Session id and derives the caller from auth.uid().
create function is_session_host(s uuid)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from sessions where id = s and host_id = auth.uid());
$$;
revoke all on function is_session_host(uuid) from public, anon;
grant execute on function is_session_host(uuid) to authenticated;

drop policy participants_self_insert on participants;
create policy participants_self_insert on participants
  for insert with check (
    user_id = auth.uid()
    and (
      is_session_host(session_id)
      or exists (
        select 1 from sessions s
        where s.id = session_id and s.join_code is not null
      )
    )
  );
