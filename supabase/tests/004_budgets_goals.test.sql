begin;
select plan(13);

insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('33333333-3333-3333-3333-333333333333', 'bud-a@example.com', '{"full_name":"A","terms_version":"2026-12"}', 'authenticated', 'authenticated'),
       ('44444444-4444-4444-4444-444444444444', 'bud-b@example.com', '{"full_name":"B","terms_version":"2026-12"}', 'authenticated', 'authenticated');
update public.profiles set base_currency = 'NGN' where user_id in ('33333333-3333-3333-3333-333333333333', '44444444-4444-4444-4444-444444444444');
select set_config('t.ws_a', (select id::text from public.workspaces where created_by = '33333333-3333-3333-3333-333333333333'), true);
select set_config('t.ws_b', (select id::text from public.workspaces where created_by = '44444444-4444-4444-4444-444444444444'), true);
select set_config('t.food_a', (select id::text from public.categories where workspace_id = current_setting('t.ws_a')::uuid and name = 'Food and groceries'), true);
select set_config('t.food_b', (select id::text from public.categories where workspace_id = current_setting('t.ws_b')::uuid and name = 'Food and groceries'), true);
select set_config('t.salary_a', (select id::text from public.categories where workspace_id = current_setting('t.ws_a')::uuid and name = 'Salary'), true);

-- Setting a monthly budget on the profile creates the overall budget once.
update public.profiles set monthly_budget_minor = 40000000 where user_id = '33333333-3333-3333-3333-333333333333';
select is((select amount_minor from public.budgets where workspace_id = current_setting('t.ws_a')::uuid and category_id is null), 40000000::bigint,
  'onboarding monthly budget becomes the overall budget');
update public.profiles set monthly_budget_minor = 50000000 where user_id = '33333333-3333-3333-3333-333333333333';
select is((select count(*)::int from public.budgets where workspace_id = current_setting('t.ws_a')::uuid), 1, 'no second overall budget is created');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated","aal":"aal1"}', true);

select lives_ok(format($q$insert into public.budgets (workspace_id, category_id, amount_minor) values ('%s', '%s', 8000000)$q$, current_setting('t.ws_a'), current_setting('t.food_a')),
  'category budget can be created');
select throws_ok(format($q$insert into public.budgets (workspace_id, category_id, amount_minor) values ('%s', '%s', 100)$q$, current_setting('t.ws_a'), current_setting('t.food_a')),
  '23505', null, 'one budget per category');
select throws_ok(format($q$insert into public.budgets (workspace_id, category_id, amount_minor) values ('%s', '%s', 100)$q$, current_setting('t.ws_a'), current_setting('t.salary_a')),
  '23514', 'Budgets can only be set for spending categories', 'income categories cannot have budgets');
select throws_ok(format($q$insert into public.budgets (workspace_id, category_id, amount_minor) values ('%s', '%s', 100)$q$, current_setting('t.ws_a'), current_setting('t.food_b')),
  '23503', 'Category not found', 'another workspace''s category is rejected');
select throws_ok(format($q$insert into public.budgets (workspace_id, amount_minor) values ('%s', 100)$q$, current_setting('t.ws_b')),
  '42501', null, 'cannot create a budget in another workspace');

insert into public.goals (id, workspace_id, name, type, target_minor, currency)
values ('cccccccc-0000-0000-0000-000000000001', current_setting('t.ws_a')::uuid, 'Emergency fund', 'emergency_fund', 120000000, 'NGN');
select lives_ok(format($q$insert into public.goal_contributions (workspace_id, goal_id, occurred_on, amount_minor) values ('%s', 'cccccccc-0000-0000-0000-000000000001', '2026-12-01', 5000000)$q$, current_setting('t.ws_a')),
  'contribution can be added');
select throws_ok($q$insert into public.goal_contributions (workspace_id, goal_id, occurred_on, amount_minor) values ((select id from public.workspaces limit 1), 'cccccccc-0000-0000-0000-000000000001', '2026-12-01', 0)$q$,
  null, null, 'zero contributions are rejected');

insert into public.alerts (workspace_id, kind, ref_id, period_key, title, body)
values (current_setting('t.ws_a')::uuid, 'budget_threshold', current_setting('t.food_a')::uuid, '2026-12', 'Food at 80%', 'x');
select throws_ok(format($q$insert into public.alerts (workspace_id, kind, ref_id, period_key, title, body) values ('%s', 'budget_threshold', '%s', '2026-12', 'again', 'x')$q$, current_setting('t.ws_a'), current_setting('t.food_a')),
  '23505', null, 'the same alert is not raised twice in a period');
select throws_ok($q$delete from public.alerts$q$, '42501', null, 'alerts cannot be deleted by users');
update public.alerts set read_at = now();
select isnt((select read_at from public.alerts limit 1), null, 'alerts can be marked read');

select set_config('request.jwt.claims', '{"sub":"44444444-4444-4444-4444-444444444444","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.budgets) + (select count(*)::int from public.goal_contributions) + (select count(*)::int from public.alerts), 0,
  'another user sees no budgets, contributions or alerts');

select * from finish();
rollback;
