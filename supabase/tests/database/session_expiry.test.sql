begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users (id, aud, role) values
  ('15000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated'),
  ('15000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated');
insert into profiles (id) values
  ('15000000-0000-0000-0000-000000000001'),
  ('15000000-0000-0000-0000-000000000002');
-- a1 is open and live, a2 is open but past expires_at, a3 is picked but past expires_at.
insert into sessions (id, host_id, center, radius_m, expected_size, join_code, expires_at, status, current_pick_rank) values
  ('15000000-0000-0000-0000-0000000000a1', '15000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3, 'EXP0A1', now() + interval '1 hour', 'open', null),
  ('15000000-0000-0000-0000-0000000000a2', '15000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3, 'EXP0A2', now() - interval '1 minute', 'open', null),
  ('15000000-0000-0000-0000-0000000000a3', '15000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3, 'EXP0A3', now() - interval '1 minute', 'picked', 0);
insert into participants (session_id, user_id) values
  ('15000000-0000-0000-0000-0000000000a1', '15000000-0000-0000-0000-000000000002'),
  ('15000000-0000-0000-0000-0000000000a2', '15000000-0000-0000-0000-000000000002');

set local role authenticated;
select set_config('request.jwt.claim.sub', '15000000-0000-0000-0000-000000000002', true);

update participants set mood = 'tipid'
  where session_id = '15000000-0000-0000-0000-0000000000a1';
update participants set mood = 'tipid'
  where session_id = '15000000-0000-0000-0000-0000000000a2';
reset role;

select extensions.is(
  (select mood from participants where session_id = '15000000-0000-0000-0000-0000000000a1'),
  'tipid',
  'a Participant can still submit before expires_at'
);
select extensions.is(
  (select mood from participants where session_id = '15000000-0000-0000-0000-0000000000a2'),
  null,
  'a Participant update changes nothing once expires_at has passed'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '15000000-0000-0000-0000-000000000001', true);

select extensions.throws_ok(
  $$select advance_pick('15000000-0000-0000-0000-0000000000a3')$$,
  'P0001', 'session expired', 'advance_pick refuses an expired Session'
);
select extensions.throws_ok(
  $$select claim_google_enrichment('15000000-0000-0000-0000-0000000000a3')$$,
  'P0001', 'session expired', 'claim_google_enrichment refuses an expired Session'
);
reset role;

select extensions.is(
  (select count(*)::int from sessions where id = '15000000-0000-0000-0000-0000000000a3'),
  1, 'the expired Session row survives'
);

select * from extensions.finish();
rollback;
