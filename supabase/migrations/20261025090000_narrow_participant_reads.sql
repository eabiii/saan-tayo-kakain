-- A Participant reads only their own full row; what the lobby shows about the others
-- is built server-side after the membership check (lobby route, service client).
drop policy participants_read on participants;
create policy participants_read on participants
  for select using (user_id = auth.uid());

-- Realtime sends the whole changed row to every member, so neither participants (other
-- people's answers) nor sessions (host_id) can be published. Members subscribe to a
-- signal row that names no one: its rev goes up on every join, answer or Session change.
alter publication supabase_realtime drop table public.participants;
alter publication supabase_realtime drop table public.sessions;

create table session_signals (
  session_id uuid primary key references sessions on delete cascade,
  rev        int not null default 0
);
alter table session_signals enable row level security;
create policy session_signals_read on session_signals
  for select using (is_participant(session_id));
alter publication supabase_realtime add table public.session_signals;

create function bump_session_signal() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_session uuid;
begin
  if tg_table_name = 'sessions' then v_session := new.id; else v_session := new.session_id; end if;
  insert into session_signals (session_id) values (v_session)
  on conflict (session_id) do update set rev = session_signals.rev + 1;
  return null;
end;
$$;
revoke all on function bump_session_signal() from public;

create trigger participants_signal after insert or update on participants
  for each row execute function bump_session_signal();
create trigger sessions_signal after update on sessions
  for each row execute function bump_session_signal();
