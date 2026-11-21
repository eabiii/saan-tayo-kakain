begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users (id, aud, role)
values ('10000000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated');
insert into profiles (id) values ('10000000-0000-0000-0000-0000000000a1');
insert into places (id, source, source_id, name, geog)
values ('20000000-0000-0000-0000-0000000000a1', 'overture', 'score-0', 'Kainan Score', 'POINT(121.0455 14.5465)');
insert into sessions (id, host_id, center, radius_m, expected_size, status, current_pick_rank)
values ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1',
        'POINT(121.0455 14.5465)', 1500, 1, 'picked', 0);
insert into participants (session_id, user_id, mood, submitted_at)
values ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000a1', 'masarap-lang', now());
insert into picks (session_id, place_id, rank, score, score_breakdown)
values ('30000000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-0000000000a1', 0, 7,
        '{"alreadyTriedCount": 1, "participantScores": {"x": 3}}');

-- An old row carrying participantScores is scrubbed; the rest of the breakdown stays.
select scrub_pick_participant_scores();
select extensions.is(
  (select score_breakdown from picks where rank = 0),
  '{"alreadyTriedCount": 1}'::jsonb,
  'the scrub removes participantScores and keeps the other keys'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000a1', true);
set local role authenticated;

select extensions.throws_ok(
  $$ select score from picks $$,
  '42501', null,
  'a Participant token cannot select picks.score'
);
select extensions.throws_ok(
  $$ select * from picks $$,
  '42501', null,
  'select * on picks is refused too'
);
select extensions.is(
  (select rank from picks where session_id = '30000000-0000-0000-0000-0000000000a1'),
  0,
  'a Participant can still read rank'
);
select extensions.is(
  (select score_breakdown ->> 'alreadyTriedCount' from picks where rank = 0),
  '1',
  'a Participant can still read score_breakdown'
);

reset role;
select * from extensions.finish();
rollback;
