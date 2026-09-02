-- Row Level Security. PLAN.md §4.
--
-- The rule that matters: a Person's Visit history is never readable by anyone
-- else, in any form other than an aggregate count. Names leak one person's
-- history to another. See ADR-0003.

alter table profiles     enable row level security;
alter table places       enable row level security;
alter table sessions     enable row level security;
alter table participants enable row level security;
alter table picks        enable row level security;
alter table visits       enable row level security;

-- ── profiles ───────────────────────────────────────────────────────────────
-- Own row only. Dietary is nobody else's business.
create policy profiles_self_read on profiles
  for select using (id = auth.uid());
create policy profiles_self_write on profiles
  for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_self_insert on profiles
  for insert with check (id = auth.uid());

-- ── places ─────────────────────────────────────────────────────────────────
-- The Corpus is ours and carries no personal data. Readable by anyone signed
-- in; written only by the import job under the service role.
create policy places_read on places
  for select to authenticated using (true);

-- ── sessions ───────────────────────────────────────────────────────────────
create or replace function is_participant(s uuid)
returns boolean language sql stable security definer set search_path = public, extensions as $$
  select exists (
    select 1 from participants
    where session_id = s and user_id = auth.uid()
  );
$$;

create policy sessions_read on sessions
  for select using (host_id = auth.uid() or is_participant(id));
create policy sessions_host_insert on sessions
  for insert with check (host_id = auth.uid());
-- Only the Host may Pick or Re-roll, so only the Host may move status.
create policy sessions_host_update on sessions
  for update using (host_id = auth.uid()) with check (host_id = auth.uid());

-- ── participants ───────────────────────────────────────────────────────────
-- Read everyone in a Session you are in (the lobby needs this); write only
-- your own row.
create policy participants_read on participants
  for select using (is_participant(session_id));
create policy participants_self_insert on participants
  for insert with check (user_id = auth.uid());
create policy participants_self_update on participants
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ── picks ──────────────────────────────────────────────────────────────────
-- Readable by the Session; written only by the pick route under the service
-- role, so the client cannot forge a Pick.
create policy picks_read on picks
  for select using (is_participant(session_id));

-- ── visits ─────────────────────────────────────────────────────────────────
-- Own rows only, always. Group "already tried" is served by
-- already_tried_count() below, which returns a number and never rows.
create policy visits_self_read on visits
  for select using (user_id = auth.uid());
create policy visits_self_update on visits
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy visits_self_delete on visits
  for delete using (user_id = auth.uid());
-- No insert policy: Visits are created only by confirm_arrival().
