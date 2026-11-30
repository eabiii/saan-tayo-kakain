begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(4);

insert into auth.users (id, aud, role)
values ('11000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated');
insert into profiles (id) values ('11000000-0000-0000-0000-000000000001');

select extensions.lives_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size)
    values ('11000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 1)$$,
  'a Party of 1 is accepted'
);
select extensions.lives_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size)
    values ('11000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 10)$$,
  'a Party of 10 is accepted'
);
select extensions.throws_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size)
    values ('11000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 0)$$,
  '23514', null, 'a Party of 0 is rejected'
);
select extensions.throws_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size)
    values ('11000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 11)$$,
  '23514', null, 'a Party of 11 is rejected'
);

select * from extensions.finish();
rollback;
