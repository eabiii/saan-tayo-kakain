begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(4);

insert into auth.users (id, aud, role) values
  ('13000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated'),
  ('13000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated');
insert into profiles (id) values
  ('13000000-0000-0000-0000-000000000001'),
  ('13000000-0000-0000-0000-000000000002');
insert into sessions (id, host_id, center, radius_m, expected_size, join_code) values
  ('13000000-0000-0000-0000-0000000000a1', '13000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3, 'JN3D9Z');
insert into sessions (id, host_id, center, radius_m, expected_size) values
  ('13000000-0000-0000-0000-0000000000a2', '13000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3);

select extensions.lives_ok(
  $$insert into participants (session_id, user_id) values
    ('13000000-0000-0000-0000-0000000000a1', '13000000-0000-0000-0000-000000000002')$$,
  'a joined Participant can have no Mood yet (deciding)'
);

set local role authenticated;
select set_config('request.jwt.claim.sub', '13000000-0000-0000-0000-000000000002', true);

select extensions.throws_ok(
  $$insert into participants (session_id, user_id) values
    ('13000000-0000-0000-0000-0000000000a2', '13000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'the insert policy still refuses a Session that was never shared'
);

select extensions.lives_ok(
  $$update participants set mood = 'tipid', submitted_at = now()
    where session_id = '13000000-0000-0000-0000-0000000000a1'$$,
  'a Participant can submit while the Session is open'
);

reset role;
update sessions set status = 'picked' where id = '13000000-0000-0000-0000-0000000000a1';
set local role authenticated;
select set_config('request.jwt.claim.sub', '13000000-0000-0000-0000-000000000002', true);
update participants set mood = 'comfort-food'
  where session_id = '13000000-0000-0000-0000-0000000000a1';
reset role;
select extensions.is(
  (select mood from participants where session_id = '13000000-0000-0000-0000-0000000000a1'),
  'tipid',
  'an edit after the Pick changes nothing'
);

select * from extensions.finish();
rollback;
