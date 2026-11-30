begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

insert into auth.users (id, aud, role)
  select ('15000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid, 'authenticated', 'authenticated'
  from generate_series(1, 3) n;
insert into profiles (id)
  select ('15000000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid from generate_series(1, 3) n;
insert into sessions (id, host_id, center, radius_m, expected_size, join_code) values
  ('15000000-0000-0000-0000-0000000000a1', '15000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3, 'PIN0AA'),
  ('15000000-0000-0000-0000-0000000000a2', '15000000-0000-0000-0000-000000000002', 'POINT(121.0455 14.5465)', 1500, 3, 'PIN0BB'),
  ('15000000-0000-0000-0000-0000000000a3', '15000000-0000-0000-0000-000000000002', 'POINT(121.0455 14.5465)', 1500, 3, null);
-- User 3 is a Participant of a1 and passes the update policy there.
insert into participants (session_id, user_id, mood) values
  ('15000000-0000-0000-0000-0000000000a1', '15000000-0000-0000-0000-000000000003', 'tipid');

set local role authenticated;
select set_config('request.jwt.claim.sub', '15000000-0000-0000-0000-000000000003', true);

select extensions.throws_ok(
  $$update participants set session_id = '15000000-0000-0000-0000-0000000000a2'
    where user_id = '15000000-0000-0000-0000-000000000003'$$,
  '42501', null, 'a Participant cannot move their row to another shared Session'
);
select extensions.throws_ok(
  $$update participants set session_id = '15000000-0000-0000-0000-0000000000a3'
    where user_id = '15000000-0000-0000-0000-000000000003'$$,
  '42501', null, 'a Participant cannot move their row to an unshared Session'
);
select extensions.throws_ok(
  $$update participants set user_id = '15000000-0000-0000-0000-000000000001'
    where user_id = '15000000-0000-0000-0000-000000000003'$$,
  '42501', null, 'a Participant cannot change their user_id'
);

reset role;
select extensions.is(
  (select count(*)::int from participants where session_id in
    ('15000000-0000-0000-0000-0000000000a2', '15000000-0000-0000-0000-0000000000a3')),
  0, 'the target Sessions gained no Participant'
);
select extensions.is(
  (select count(*)::int from participants where session_id = '15000000-0000-0000-0000-0000000000a1'
    and user_id = '15000000-0000-0000-0000-000000000003'),
  1, 'the row stayed in its own Session'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '15000000-0000-0000-0000-000000000003', true);
select extensions.lives_ok(
  $$update participants set mood = 'comfort-food', cuisines = '{korean}', avoid = '{japanese}',
      submitted_at = now(), display_name = 'Ana'
    where user_id = '15000000-0000-0000-0000-000000000003'$$,
  'a Participant can still update mood, cuisines, avoid, submitted_at and display_name'
);
reset role;
select extensions.is(
  (select mood from participants where user_id = '15000000-0000-0000-0000-000000000003'),
  'comfort-food', 'the update landed'
);

select * from extensions.finish();
rollback;
