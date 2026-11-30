-- A Participant row belongs to one Session and one user for life; moving it would skip the Join Code and the cap.
create function pin_participant_row()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.session_id is distinct from old.session_id or new.user_id is distinct from old.user_id then
    raise exception 'participant-pinned' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger participants_pin_row
  before update on participants
  for each row execute function pin_participant_row();
