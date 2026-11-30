-- A joined Participant is deciding until they submit: no Mood yet.
-- Ready = mood is set and submitted_at is set.
alter table participants alter column mood drop not null;

-- Submissions can change until the Pick; after it, a Person's row is frozen.
drop policy participants_self_update on participants;
create policy participants_self_update on participants
  for update
  using (
    user_id = auth.uid()
    and exists (select 1 from sessions s where s.id = session_id and s.status = 'open')
  )
  with check (user_id = auth.uid());
