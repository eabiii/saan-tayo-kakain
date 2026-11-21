-- Mirrors MAX_PARTICIPANTS in lib/domain/session.ts (10). The row lock on the Session
-- serialises concurrent joins, so the count cannot be raced. The function runs as owner so
-- the count sees every Participant, not the caller's own-row RLS view of participants.
create or replace function enforce_participant_cap() returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
begin
  perform 1 from sessions where id = new.session_id for update;
  if (select count(*) from participants where session_id = new.session_id) >= 10 then
    raise exception 'session-full' using errcode = '53400';
  end if;
  return new;
end;
$$;
revoke all on function enforce_participant_cap() from public, anon, authenticated;
