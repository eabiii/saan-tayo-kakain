begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users (id, aud, role)
  select ('14000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated'
  from generate_series(1, 12) n;
insert into profiles (id)
  select ('14000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 12) n;
insert into sessions (id, host_id, center, radius_m, expected_size, join_code) values
  ('14000000-0000-0000-0000-0000000000a1', '14000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3, 'CAP0AA'),
  ('14000000-0000-0000-0000-0000000000a2', '14000000-0000-0000-0000-000000000011', 'POINT(121.0455 14.5465)', 1500, 3, 'CAP0BB');

select extensions.lives_ok(
  $$insert into participants (session_id, user_id)
    select '14000000-0000-0000-0000-0000000000a1', ('14000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
    from generate_series(1, 10) n$$,
  'ten Participants are admitted'
);

select extensions.throws_ok(
  $$insert into participants (session_id, user_id) values
    ('14000000-0000-0000-0000-0000000000a1', '14000000-0000-0000-0000-000000000011')$$,
  '53400', 'session-full', 'an 11th Participant is refused by the database'
);

select extensions.is(
  (select count(*)::int from participants where session_id = '14000000-0000-0000-0000-0000000000a1'),
  10, 'the refused insert left ten Participants'
);

select extensions.lives_ok(
  $$insert into participants (session_id, user_id) values
    ('14000000-0000-0000-0000-0000000000a2', '14000000-0000-0000-0000-000000000012')$$,
  'the cap is per Session'
);

-- A user role sees only its own participants row, so the cap must not count under its RLS.
-- The Host passes the insert policy (is_session_host), so only the trigger can refuse.
insert into sessions (id, host_id, center, radius_m, expected_size, join_code) values
  ('14000000-0000-0000-0000-0000000000a3', '14000000-0000-0000-0000-000000000012', 'POINT(121.0455 14.5465)', 1500, 3, 'CAP0CC');
insert into participants (session_id, user_id)
  select '14000000-0000-0000-0000-0000000000a3', ('14000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid
  from generate_series(1, 10) n;
set local role authenticated;
select set_config('request.jwt.claim.sub', '14000000-0000-0000-0000-000000000012', true);
select extensions.throws_ok(
  $$insert into participants (session_id, user_id) values
    ('14000000-0000-0000-0000-0000000000a3', '14000000-0000-0000-0000-000000000012')$$,
  '53400', 'session-full', 'an 11th Participant is refused when the insert runs as authenticated'
);
reset role;

select * from extensions.finish();
rollback;
