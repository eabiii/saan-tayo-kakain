-- Mirrors MAX_PARTY_SIZE in lib/domain/solo.ts (10). The row lock on the
-- Session serialises concurrent joins, so the count cannot be raced.
create function enforce_participant_cap() returns trigger
language plpgsql
set search_path = public
as $$
begin
  perform 1 from sessions where id = new.session_id for update;
  if (select count(*) from participants where session_id = new.session_id) >= 10 then
    raise exception 'session-full' using errcode = '53400';
  end if;
  return new;
end;
$$;

create trigger participants_cap before insert on participants
  for each row execute function enforce_participant_cap();
