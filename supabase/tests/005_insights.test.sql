begin;
select plan(14);

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('55555555-5555-5555-5555-555555555555', 'ins-a@example.com', '{"full_name":"A","terms_version":"2026-12"}', 'authenticated', 'authenticated'),
       ('66666666-6666-6666-6666-666666666666', 'ins-b@example.com', '{"full_name":"B","terms_version":"2026-12"}', 'authenticated', 'authenticated');
select set_config('t.ws_a', (select id::text from public.workspaces where created_by = '55555555-5555-5555-5555-555555555555'), true);
select set_config('t.ws_b', (select id::text from public.workspaces where created_by = '66666666-6666-6666-6666-666666666666'), true);

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"55555555-5555-5555-5555-555555555555","role":"authenticated","aal":"aal1"}', true);

select lives_ok(format($q$insert into public.insights (id, workspace_id, code, confidence, dedupe_key, subject_key, period_key, facts, facts_hash, narrative, impact_minor)
  values ('dddddddd-0000-0000-0000-000000000001', '%s', 'small_frequent_spend', 'confirmed', 'small_frequent_spend:cat:2026-12', 'cat', '2026-12', '{"count":12}', 'h1', '{"observation":"x"}', 500000)$q$, current_setting('t.ws_a')),
  'the engine can store an insight in its own workspace');
select throws_ok(format($q$insert into public.insights (workspace_id, code, confidence, dedupe_key, subject_key, period_key, facts, facts_hash, narrative)
  values ('%s', 'small_frequent_spend', 'confirmed', 'small_frequent_spend:cat:2026-12', 'cat', '2026-12', '{}', 'h', '{}')$q$, current_setting('t.ws_a')),
  '23505', null, 'one row per finding (dedupe key)');
select throws_ok(format($q$insert into public.insights (workspace_id, code, confidence, dedupe_key, subject_key, period_key, facts, facts_hash, narrative)
  values ('%s', 'made_up', 'confirmed', 'made_up:x:1', 'x', '1', '{}', 'h', '{}')$q$, current_setting('t.ws_a')),
  '23514', null, 'unknown rule codes are rejected');
select throws_ok(format($q$insert into public.insights (workspace_id, code, confidence, dedupe_key, subject_key, period_key, facts, facts_hash, narrative)
  values ('%s', 'savings_decline', 'confirmed', 'savings_decline:all:2026-12', 'all', '2026-12', '{}', 'h', '{}')$q$, current_setting('t.ws_b')),
  '42501', null, 'cannot write insights into another workspace');
select lives_ok($q$update public.insights set status = 'dismissed', feedback = 'not_useful', status_changed_at = now() where id = 'dddddddd-0000-0000-0000-000000000001'$q$,
  'the user can dismiss and rate an insight');
select throws_ok($q$update public.insights set dedupe_key = 'other' where id = 'dddddddd-0000-0000-0000-000000000001'$q$,
  '42501', null, 'the user cannot rewrite the finding key');
select throws_ok($q$update public.insights set status = 'deleted' where id = 'dddddddd-0000-0000-0000-000000000001'$q$,
  '23514', null, 'status must be a known value');
select throws_ok($q$delete from public.insights where id = 'dddddddd-0000-0000-0000-000000000001'$q$,
  '42501', null, 'insights cannot be deleted by the user');

select set_config('t.fp1', public.insight_fingerprint(current_setting('t.ws_a')::uuid, '2026-12-17'), true);
insert into public.budgets (workspace_id, amount_minor) values (current_setting('t.ws_a')::uuid, 100000);
select isnt(public.insight_fingerprint(current_setting('t.ws_a')::uuid, '2026-12-17'), current_setting('t.fp1'), 'the fingerprint changes when a budget changes');
select isnt(public.insight_fingerprint(current_setting('t.ws_a')::uuid, '2026-12-18'), public.insight_fingerprint(current_setting('t.ws_a')::uuid, '2026-12-17'), 'the fingerprint changes every day');
select lives_ok(format($q$insert into public.insight_runs (workspace_id, fingerprint, dedupe_keys) values ('%s', 'abc', '{x}')$q$, current_setting('t.ws_a')), 'the engine records its run');

select set_config('request.jwt.claims', '{"sub":"66666666-6666-6666-6666-666666666666","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.insights), 0, 'another user cannot see the insight');
select is((select count(*)::int from public.insight_runs), 0, 'another user cannot see engine runs');
update public.insights set status = 'new' where id = 'dddddddd-0000-0000-0000-000000000001';
reset role;
select is((select status from public.insights where id = 'dddddddd-0000-0000-0000-000000000001'), 'dismissed', 'another user cannot change the insight');

select * from finish();
rollback;
