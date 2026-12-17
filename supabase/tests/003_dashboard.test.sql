begin;
select plan(9);

-- Two users with their own workspaces.
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values ('11111111-1111-1111-1111-111111111111', 'dash-a@example.com', '{"full_name":"A","terms_version":"2026-12"}', 'authenticated', 'authenticated'),
       ('22222222-2222-2222-2222-222222222222', 'dash-b@example.com', '{"full_name":"B","terms_version":"2026-12"}', 'authenticated', 'authenticated');
update public.profiles set base_currency = 'NGN' where user_id in ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');

select set_config('t.ws_a', (select id::text from public.workspaces where created_by = '11111111-1111-1111-1111-111111111111'), true);
select set_config('t.ws_b', (select id::text from public.workspaces where created_by = '22222222-2222-2222-2222-222222222222'), true);

insert into public.wallets (id, workspace_id, name, type, currency, opening_balance_minor, opening_date) values
  ('aaaaaaaa-0000-0000-0000-000000000001', current_setting('t.ws_a')::uuid, 'Bank', 'bank', 'NGN', 10000000, '2026-01-01'),
  ('aaaaaaaa-0000-0000-0000-000000000002', current_setting('t.ws_a')::uuid, 'Savings', 'savings', 'NGN', 0, '2026-01-01'),
  ('bbbbbbbb-0000-0000-0000-000000000001', current_setting('t.ws_b')::uuid, 'Bank', 'bank', 'NGN', 0, '2026-01-01');

select set_config('t.food', (select id::text from public.categories where workspace_id = current_setting('t.ws_a')::uuid and name = 'Food and groceries'), true);
select set_config('t.salary', (select id::text from public.categories where workspace_id = current_setting('t.ws_a')::uuid and name = 'Salary'), true);
select set_config('t.salary_b', (select id::text from public.categories where workspace_id = current_setting('t.ws_b')::uuid and name = 'Salary'), true);

insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, to_wallet_id, category_id,
  original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency, dedupe_hash, created_by)
values
  (current_setting('t.ws_a')::uuid, 'income', '2026-11-25', 'Salary', null, 'aaaaaaaa-0000-0000-0000-000000000001', current_setting('t.salary')::uuid, 65000000, 'NGN', null, 65000000, 65000000, 'NGN', 'a1', '11111111-1111-1111-1111-111111111111'),
  (current_setting('t.ws_a')::uuid, 'expense', '2026-11-26', 'Food 1', 'aaaaaaaa-0000-0000-0000-000000000001', null, current_setting('t.food')::uuid, 1000000, 'NGN', 1000000, null, 1000000, 'NGN', 'a2', '11111111-1111-1111-1111-111111111111'),
  (current_setting('t.ws_a')::uuid, 'expense', '2026-11-26', 'Food 2', 'aaaaaaaa-0000-0000-0000-000000000001', null, current_setting('t.food')::uuid, 500000, 'NGN', 500000, null, 500000, 'NGN', 'a3', '11111111-1111-1111-1111-111111111111'),
  (current_setting('t.ws_a')::uuid, 'savings_contribution', '2026-11-27', 'Save', 'aaaaaaaa-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000002', (select id from public.categories where workspace_id = current_setting('t.ws_a')::uuid and name = 'Savings'), 5000000, 'NGN', 5000000, 5000000, 5000000, 'NGN', 'a4', '11111111-1111-1111-1111-111111111111'),
  (current_setting('t.ws_b')::uuid, 'income', '2026-11-25', 'B salary', null, 'bbbbbbbb-0000-0000-0000-000000000001', current_setting('t.salary_b')::uuid, 99900, 'NGN', null, 99900, 99900, 'NGN', 'b1', '22222222-2222-2222-2222-222222222222');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","aal":"aal1"}', true);

select is((select count(*)::int from public.ledger_summary(current_setting('t.ws_a')::uuid, '2026-11-01', '2026-11-30')), 3,
  'same-day, same-category expenses are summed into one row');
select is((select base_amount_minor from public.ledger_summary(current_setting('t.ws_a')::uuid, '2026-11-01', '2026-11-30') where kind = 'expense'), 1500000::bigint,
  'expense amounts are summed');
select is((select txn_count from public.ledger_summary(current_setting('t.ws_a')::uuid, '2026-11-01', '2026-11-30') where kind = 'expense'), 2, 'counts transactions');
select is((select is_essential from public.ledger_summary(current_setting('t.ws_a')::uuid, '2026-11-01', '2026-11-30') where kind = 'expense'), true,
  'category default fills in the essential flag');
select is((select count(*)::int from public.ledger_summary(current_setting('t.ws_b')::uuid, '2026-11-01', '2026-11-30')), 0,
  'another workspace returns nothing (RLS)');
select is((select count(*)::int from public.ledger_summary(current_setting('t.ws_a')::uuid, '2010-01-01', '2026-11-30')), 0,
  'ranges over ten years are refused (empty)');

select is((select sum(net_minor)::bigint from public.wallet_daily_flows(current_setting('t.ws_a')::uuid, '2026-11-01') where wallet_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  (65000000 - 1000000 - 500000 - 5000000)::bigint, 'bank net flow after a date');
select is((select sum(net_minor)::bigint from public.wallet_daily_flows(current_setting('t.ws_a')::uuid, '2026-11-26') where wallet_id = 'aaaaaaaa-0000-0000-0000-000000000001'),
  -5000000::bigint, 'only movements after the date are included');
select is((select count(*)::int from public.wallet_daily_flows(current_setting('t.ws_b')::uuid, '2026-01-01')), 0, 'another workspace''s flows are hidden');

select * from finish();
rollback;
