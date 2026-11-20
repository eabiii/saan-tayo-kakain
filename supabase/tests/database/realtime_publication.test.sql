begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(2);

select extensions.ok(
  exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sessions'),
  'sessions is published to Realtime'
);
select extensions.ok(
  exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'participants'),
  'participants is published to Realtime'
);

select * from extensions.finish();
rollback;
