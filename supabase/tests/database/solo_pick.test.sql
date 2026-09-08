begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(6);

insert into auth.users (id, aud, role)
values
  ('10000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated'),
  ('10000000-0000-0000-0000-000000000002', 'authenticated', 'authenticated');

insert into profiles (id)
values
  ('10000000-0000-0000-0000-000000000001'),
  ('10000000-0000-0000-0000-000000000002');

insert into places (id, source, source_id, name, geog)
values
  ('20000000-0000-0000-0000-000000000001', 'overture', 'test-0', 'Kainan Zero', 'POINT(121.0455 14.5465)'),
  ('20000000-0000-0000-0000-000000000002', 'overture', 'test-1', 'Kainan One', 'POINT(121.0456 14.5466)');

insert into sessions (id, host_id, center, radius_m, expected_size, status, current_pick_rank)
values (
  '30000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'POINT(121.0455 14.5465)', 1500, 1, 'picked', 0
);

insert into participants (session_id, user_id, mood, submitted_at)
values (
  '30000000-0000-0000-0000-000000000001',
  '10000000-0000-0000-0000-000000000001',
  'masarap-lang', now()
);

insert into picks (session_id, place_id, rank, score)
values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 0, 10),
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002', 1, 9);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
select extensions.is(
  advance_pick('30000000-0000-0000-0000-000000000001'),
  1,
  'Re-roll advances to the next persisted rank'
);
select extensions.is(
  (select current_pick_rank from sessions where id = '30000000-0000-0000-0000-000000000001'),
  1,
  'the Session records the active rank'
);
select extensions.throws_ok(
  $$ select advance_pick('30000000-0000-0000-0000-000000000001') $$,
  'P0001', 'no more picks',
  'Re-roll fails when no persisted Pick remains'
);
select extensions.is(
  confirm_arrival('30000000-0000-0000-0000-000000000001'),
  1,
  'Arrival creates one Visit'
);
select extensions.is(
  (select place_id from visits where session_id = '30000000-0000-0000-0000-000000000001'),
  '20000000-0000-0000-0000-000000000002'::uuid,
  'Arrival resolves the Place at current_pick_rank'
);

select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);
select extensions.throws_ok(
  $$ select advance_pick('30000000-0000-0000-0000-000000000001') $$,
  'P0001', 'not the host of this session',
  'a non-Host cannot Re-roll'
);

select * from extensions.finish();
rollback;
