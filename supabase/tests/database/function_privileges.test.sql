begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(11);

-- The RPCs a Participant token calls: signed-in callers keep execute, anon does not.
select extensions.is(
  (select bool_or(has_function_privilege('anon', f, 'execute'))
   from unnest(array[
     'advance_pick(uuid)', 'claim_google_enrichment(uuid)', 'confirm_arrival(uuid)',
     'already_tried_counts(uuid)', 'candidates_for_session(uuid)', 'is_session_host(uuid)'
   ]::regprocedure[]) as f),
  false,
  'anon cannot execute any Participant-facing function'
);
select extensions.is(
  (select bool_and(has_function_privilege('authenticated', f, 'execute'))
   from unnest(array[
     'advance_pick(uuid)', 'claim_google_enrichment(uuid)', 'confirm_arrival(uuid)',
     'already_tried_counts(uuid)', 'candidates_for_session(uuid)', 'is_session_host(uuid)'
   ]::regprocedure[]) as f),
  true,
  'authenticated still executes every Participant-facing function'
);

-- Trigger functions are never callable by a token.
select extensions.is(has_function_privilege('anon', 'bump_session_signal()', 'execute'), false, 'anon cannot execute bump_session_signal');
select extensions.is(has_function_privilege('authenticated', 'bump_session_signal()', 'execute'), false, 'authenticated cannot execute bump_session_signal');
select extensions.is(has_function_privilege('anon', 'enforce_participant_cap()', 'execute'), false, 'anon cannot execute enforce_participant_cap');
select extensions.is(has_function_privilege('authenticated', 'enforce_participant_cap()', 'execute'), false, 'authenticated cannot execute enforce_participant_cap');

-- The one-off scrub has run and its function is gone.
select extensions.hasnt_function('public', 'scrub_pick_participant_scores', 'the one-off scrub function is dropped');
select extensions.is(has_function_privilege('public'::name, 'advance_pick(uuid)', 'execute'), false, 'PUBLIC cannot execute advance_pick');

-- is_participant backs the RLS policies; only signed-in callers may execute it.
select extensions.is(has_function_privilege('anon', 'is_participant(uuid)', 'execute'), false, 'anon cannot execute is_participant');
select extensions.is(has_function_privilege('public'::name, 'is_participant(uuid)', 'execute'), false, 'PUBLIC cannot execute is_participant');
select extensions.is(has_function_privilege('authenticated', 'is_participant(uuid)', 'execute'), true, 'authenticated executes is_participant');

select * from extensions.finish();
rollback;
