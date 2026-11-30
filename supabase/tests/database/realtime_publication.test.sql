begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

select extensions.ok(
  exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'session_signals'),
  'session_signals is published to Realtime'
);
select extensions.ok(
  not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename in ('sessions', 'participants')),
  'sessions and participants are not published: their rows name people and carry answers'
);

insert into auth.users (id, aud, role) values ('15000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated');
insert into profiles (id) values ('15000000-0000-0000-0000-000000000001');
insert into sessions (id, host_id, center, radius_m, expected_size) values
  ('15000000-0000-0000-0000-0000000000a1', '15000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 3);
insert into participants (session_id, user_id) values
  ('15000000-0000-0000-0000-0000000000a1', '15000000-0000-0000-0000-000000000001');
update participants set mood = 'tipid' where session_id = '15000000-0000-0000-0000-0000000000a1';
update sessions set expected_size = 4 where id = '15000000-0000-0000-0000-0000000000a1';
select extensions.cmp_ok(
  (select rev from session_signals where session_id = '15000000-0000-0000-0000-0000000000a1'),
  '>=', 2, 'a join, an answer and a Session change each bump the signal members refetch on'
);
select extensions.is(
  (select count(*)::int from session_signals where session_id = '15000000-0000-0000-0000-0000000000a1'),
  1, 'there is one signal row per Session'
);

-- An anon read of the signal is empty, not a permission error, now is_participant is not anon's to run.
set local role anon;
select extensions.is(
  (select count(*)::int from session_signals), 0,
  'anon reads no signal rows and gets no error'
);
reset role;

select * from extensions.finish();
rollback;
