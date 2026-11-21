-- is_participant backs RLS policies and is for signed-in callers only, like the other
-- Participant-facing functions (see 20261122090000_final_cleanups.sql).
revoke all on function is_participant(uuid) from public, anon;
grant execute on function is_participant(uuid) to authenticated;

-- session_signals_read was TO public, so an anon read would now raise 42501 instead of
-- returning no rows. Scope it to authenticated; anon sees nothing, as before. sessions and
-- picks already grant select to authenticated only, so their policies are unaffected.
drop policy session_signals_read on session_signals;
create policy session_signals_read on session_signals
  for select to authenticated using (is_participant(session_id));
