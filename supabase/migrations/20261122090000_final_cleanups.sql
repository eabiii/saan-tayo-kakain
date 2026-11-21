-- The one-off scrub of participantScores has run; nothing writes them any more.
drop function scrub_pick_participant_scores();

-- One rule for who may execute what. Participant-facing RPCs: signed-in callers only, so
-- revoke the PUBLIC and anon grants (Supabase also grants execute to anon directly).
revoke all on function advance_pick(uuid) from public, anon;
revoke all on function claim_google_enrichment(uuid) from public, anon;
revoke all on function confirm_arrival(uuid) from public, anon;
revoke all on function already_tried_counts(uuid) from public, anon;
revoke all on function candidates_for_session(uuid) from public, anon;
-- Trigger functions: no token role calls them directly.
revoke all on function bump_session_signal() from public, anon, authenticated;
