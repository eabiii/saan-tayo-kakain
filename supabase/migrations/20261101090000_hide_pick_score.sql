-- picks.score is the group sum. In a small Party the gaps between ranks hint at who has
-- Visited a Place, so no Participant token may read it. Server code reads it (if ever)
-- through the service role; Re-roll orders by rank and the definer functions run as owner.
revoke select on picks from anon, authenticated;
grant select (id, session_id, place_id, rank, score_breakdown, created_at) on picks to authenticated;

-- Picks saved before participantScores stopped being persisted may still carry it.
create function scrub_pick_participant_scores() returns void
language sql as $$
  update picks set score_breakdown = score_breakdown - 'participantScores'
  where score_breakdown ? 'participantScores';
$$;
revoke all on function scrub_pick_participant_scores() from public, anon, authenticated;

select scrub_pick_participant_scores();
