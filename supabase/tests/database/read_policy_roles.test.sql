begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(2);

-- Both read through is_participant, which anon cannot execute, so neither may apply to anon.
select extensions.policy_roles_are('public', 'sessions', 'sessions_read', array['authenticated'], 'sessions_read applies to authenticated only');
select extensions.policy_roles_are('public', 'picks', 'picks_read', array['authenticated'], 'picks_read applies to authenticated only');

select * from extensions.finish();
rollback;
