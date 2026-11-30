-- A Person may not turn a guessed, unshared Session id into membership by
-- inserting themselves. Hosts can create their own Participant; Joiners can
-- only enter after Share has minted an unguessable Join Code.
drop policy participants_self_insert on participants;
create policy participants_self_insert on participants
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from sessions s
      where s.id = session_id
        and (s.host_id = auth.uid() or s.join_code is not null)
    )
  );
