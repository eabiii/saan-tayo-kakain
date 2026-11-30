begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(10);

insert into auth.users (id, aud, role) values
  ('10000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated'),
  ('10000000-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated');
insert into profiles (id) values
  ('10000000-0000-0000-0000-0000000000b1'),
  ('10000000-0000-0000-0000-0000000000b2');
insert into sessions (id, host_id, center, radius_m, expected_size, area_label)
values ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1',
        'POINT(121.0455 14.5465)', 1500, 2, 'BGC');
insert into participants (session_id, user_id, mood, submitted_at) values
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b1', 'masarap-lang', now());

insert into sessions (id, host_id, center, radius_m, expected_size)
values ('30000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-0000000000b1',
        'POINT(121.0455 14.5465)', 1500, 2);

-- The Joiner is a Participant, so they can read the Session row but never the Host's id.
insert into participants (session_id, user_id, mood, submitted_at)
values ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-0000000000b2', 'masarap-lang', now());

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000b2', true);
set local role authenticated;

select extensions.throws_ok($$ select host_id from sessions $$, '42501', null,
  'a Joiner token cannot select sessions.host_id');
select extensions.throws_ok($$ select * from sessions $$, '42501', null,
  'select * on sessions is refused too');
select extensions.is(
  (select expected_size from sessions where id = '30000000-0000-0000-0000-0000000000b1'),
  2, 'a Joiner can still read expected_size through sessions_read');
select extensions.is(
  (select count(*)::int from sessions where id = '30000000-0000-0000-0000-0000000000b1'),
  1, 'the host_id-free read still passes the policy');

-- The Host's own token is refused too; the Host is derived server-side.
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000b1', true);
select extensions.throws_ok($$ select host_id from sessions $$, '42501', null,
  'the Host token cannot select host_id either');
select extensions.is(
  (select count(*)::int from sessions where id = '30000000-0000-0000-0000-0000000000b1'),
  1, 'the Host still passes sessions_read');
select extensions.lives_ok(
  $$ update sessions set join_code = 'ABCDEF' where id = '30000000-0000-0000-0000-0000000000b1' $$,
  'the Host can still update through sessions_host_update');

-- The Host can still add their own Participant row; a stranger cannot join an unshared Session.
select extensions.lives_ok(
  $$ insert into participants (session_id, user_id, mood) values
     ('30000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-0000000000b1', 'masarap-lang') $$,
  'the Host can insert their own Participant row on their unshared Session');
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000b2', true);
select extensions.throws_ok(
  $$ insert into participants (session_id, user_id, mood) values
     ('30000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-0000000000b2', 'masarap-lang') $$,
  '42501', null,
  'a stranger cannot insert themselves into an unshared Session');
select extensions.is(
  (select is_session_host('30000000-0000-0000-0000-0000000000b1')),
  false, 'is_session_host is false for a non-Host and takes only a Session id');

reset role;
select * from extensions.finish();
rollback;
