begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(3);

insert into auth.users (id, aud, role)
values ('12000000-0000-0000-0000-000000000001', 'authenticated', 'authenticated');
insert into profiles (id) values ('12000000-0000-0000-0000-000000000001');

select extensions.lives_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size, join_code)
    values ('12000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 2, 'AB3D9Z')$$,
  'a Session can carry a Join Code'
);
select extensions.throws_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size, join_code)
    values ('12000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 2, 'AB3D9Z')$$,
  '23505', null, 'two Sessions cannot share a Join Code'
);
select extensions.lives_ok(
  $$insert into sessions (host_id, center, radius_m, expected_size)
    values ('12000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 1),
           ('12000000-0000-0000-0000-000000000001', 'POINT(121.0455 14.5465)', 1500, 1)$$,
  'any number of never-shared Sessions keep a null Join Code'
);

select * from extensions.finish();
rollback;
