-- sessions_read and picks_read were left TO public. Both check is_participant, which anon may
-- no longer execute, and both tables grant select to authenticated only; scope them to match.
alter policy sessions_read on sessions to authenticated;
alter policy picks_read on picks to authenticated;
