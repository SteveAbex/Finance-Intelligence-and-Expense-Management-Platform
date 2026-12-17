begin;
select plan(18);

-- Schema-wide rules
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), 0, 'every public table has row-level security');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname in ('public', 'private') and p.prosecdef
             and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')), 0,
          'every security-definer function pins its search path');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')), 0, 'signed-out visitors can call no database function');
select is((select array_agg(c.relname::text order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'v') and has_table_privilege('anon', c.oid, 'select')), array['currencies'],
          'signed-out visitors can read only the currency list');
select is((select count(*)::int from information_schema.role_table_grants where grantee in ('anon', 'authenticated')
           and table_schema = 'public' and privilege_type in ('TRUNCATE', 'REFERENCES', 'TRIGGER')), 0, 'client roles cannot truncate tables');
select is((select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'private' and c.relkind = 'r' and (has_table_privilege('authenticated', c.oid, 'select') or has_table_privilege('anon', c.oid, 'select'))), 0,
          'private tables are not readable by clients');

-- Rate limits
select ok(public.check_rate_limit('test:a', 2, 60) and public.check_rate_limit('test:a', 2, 60), 'first two requests in a window pass');
select ok(not public.check_rate_limit('test:a', 2, 60), 'the third is blocked');
select ok(public.check_rate_limit('test:b', 2, 60), 'other keys are counted separately');
select is(public.rate_limit_hits('test:a', 60), 3, 'failures can be counted without adding one');

-- Audit log is append-only, even for the service role
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('99999999-0000-0000-0000-000000000001', 'sec-a@example.com', '{"full_name":"A"}', 'authenticated', 'authenticated'),
       ('99999999-0000-0000-0000-000000000002', 'sec-b@example.com', '{"full_name":"B"}', 'authenticated', 'authenticated');
set local role service_role;
select throws_ok($q$update public.audit_log set action = 'account.edited' where target_user_id = '99999999-0000-0000-0000-000000000001'$q$, '42501', null, 'audit entries cannot be edited');
select throws_ok($q$delete from public.audit_log where target_user_id = '99999999-0000-0000-0000-000000000001'$q$, '42501', null, 'audit entries cannot be deleted');
insert into public.app_errors (occurred_at, source, route, error_name) values (now() - interval '100 days', 'server', '/x', 'Error'), (now(), 'server', '/y', 'Error');
select is((public.run_retention() ->> 'errors')::int, 1, 'retention removes server errors older than 90 days');
reset role;
select lives_ok($q$delete from auth.users where id = '99999999-0000-0000-0000-000000000002'$q$, 'account deletion still anonymises the audit trail');
select is((select count(*)::int from public.audit_log where target_user_id = '99999999-0000-0000-0000-000000000002'), 0, 'no audit row keeps the deleted id');

-- Tenant isolation sweep: another user sees none of user A's rows in any workspace table
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('99999999-0000-0000-0000-000000000003', 'sec-c@example.com', '{"full_name":"C"}', 'authenticated', 'authenticated');
create function pg_temp.visible_rows(ws uuid) returns int language plpgsql as $$
declare t text; n int; total int := 0;
begin
  for t in select c.table_name from information_schema.columns c join information_schema.tables x using (table_schema, table_name)
           where c.table_schema = 'public' and c.column_name = 'workspace_id' and x.table_type = 'BASE TABLE' loop
    execute format('select count(*) from public.%I where workspace_id = %L', t, ws) into n;
    total := total + n;
  end loop;
  return total;
end $$;
grant execute on function pg_temp.visible_rows(uuid) to authenticated;
create temp table sec_ws as select id from public.workspaces where created_by = '99999999-0000-0000-0000-000000000001';
grant select on sec_ws to authenticated;
select ok(pg_temp.visible_rows((select id from sec_ws)) > 10, 'the sweep finds the owner''s rows as superuser');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"99999999-0000-0000-0000-000000000003","role":"authenticated","aal":"aal1"}', true);
select is(pg_temp.visible_rows((select id from sec_ws)), 0, 'another user sees none of them in any workspace table');
select throws_ok($q$select public.check_rate_limit('test:c', 100, 60)$q$, '42501', null, 'users cannot touch rate limits');

select * from finish();
rollback;
