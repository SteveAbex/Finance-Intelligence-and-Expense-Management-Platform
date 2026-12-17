-- Ledger integrity, balances, recurring rules and isolation. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'a@example.com', '{"full_name":"A"}', 'authenticated', 'authenticated'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'b@example.com', '{"full_name":"B"}', 'authenticated', 'authenticated');
update public.profiles set base_currency = 'NGN', country_code = 'NG';

-- Fixtures for A (as superuser)
create temp table fx (k text primary key, v uuid);
insert into fx select 'ws', id from public.workspaces where created_by = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into fx select 'wsb', id from public.workspaces where created_by = 'bbbbbbbb-0000-0000-0000-000000000002';
insert into public.wallets (id, workspace_id, name, type, currency, opening_balance_minor) values
  ('10000000-0000-0000-0000-000000000001', (select v from fx where k='ws'), 'GTBank', 'bank', 'NGN', 10000000),
  ('10000000-0000-0000-0000-000000000002', (select v from fx where k='ws'), 'Opay', 'digital_wallet', 'NGN', 0),
  ('10000000-0000-0000-0000-000000000003', (select v from fx where k='ws'), 'PiggyVest', 'savings', 'NGN', 0),
  ('10000000-0000-0000-0000-000000000004', (select v from fx where k='ws'), 'Car loan', 'loan', 'NGN', 150000000),
  ('10000000-0000-0000-0000-000000000005', (select v from fx where k='ws'), 'Dom', 'bank', 'USD', 100000),
  ('20000000-0000-0000-0000-000000000001', (select v from fx where k='wsb'), 'B bank', 'bank', 'NGN', 0);
insert into fx select 'salary', id from public.categories where workspace_id = (select v from fx where k='ws') and name = 'Salary';
insert into fx select 'food', id from public.categories where workspace_id = (select v from fx where k='ws') and name = 'Food and groceries';
insert into fx select 'savings', id from public.categories where workspace_id = (select v from fx where k='ws') and name = 'Savings';
insert into fx select 'debt', id from public.categories where workspace_id = (select v from fx where k='ws') and name = 'Debt repayment';
insert into fx select 'bfood', id from public.categories where workspace_id = (select v from fx where k='wsb') and name = 'Food and groceries';
grant select on fx to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}';

-- Valid entries
select lives_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, to_wallet_id, category_id, original_amount_minor, original_currency, to_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'income', '2026-03-01', 'Salary', '10000000-0000-0000-0000-000000000001', (select v from fx where k='salary'), 65000000, 'NGN', 65000000, 65000000, 'NGN', 'h1') $$, 'income');
select lives_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'Food', '10000000-0000-0000-0000-000000000002', (select v from fx where k='food'), 4500000, 'NGN', 4500000, 4500000, 'NGN', 'h2') $$, 'expense');
select lives_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, to_wallet_id, original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'transfer', '2026-03-02', 'Top up', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 10000000, 'NGN', 10000000, 10000000, 10000000, 'NGN', 'h3') $$, 'transfer');
select lives_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, to_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'savings_contribution', '2026-03-03', 'Save', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000003', (select v from fx where k='savings'), 5000000, 'NGN', 5000000, 5000000, 5000000, 'NGN', 'h4') $$, 'savings contribution');
select lives_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, to_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency, principal_minor, interest_minor, base_interest_minor, dedupe_hash)
  values ((select v from fx where k='ws'), 'debt_repayment', '2026-03-04', 'Loan', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000004', (select v from fx where k='debt'), 3000000, 'NGN', 3000000, 2500000, 3000000, 'NGN', 2500000, 500000, 500000, 'h5') $$, 'debt repayment with split');

-- Balances: GTBank 100,000 + 650,000 - 100,000 - 50,000 - 30,000 = 570,000; Opay 100,000 - 45,000 = 55,000; loan 1,500,000 - 25,000
select is((select balance_minor from public.wallet_balances where wallet_id = '10000000-0000-0000-0000-000000000001'), 57000000::bigint, 'bank balance = opening + in - out');
select is((select balance_minor from public.wallet_balances where wallet_id = '10000000-0000-0000-0000-000000000002'), 5500000::bigint, 'digital wallet balance');
select is((select balance_minor from public.wallet_balances where wallet_id = '10000000-0000-0000-0000-000000000003'), 5000000::bigint, 'savings balance');
select is((select balance_minor from public.wallet_balances where wallet_id = '10000000-0000-0000-0000-000000000004'), 147500000::bigint, 'loan owed falls by principal only');
select is((select sum(balance_minor)::bigint from public.wallet_balances where not is_liability and currency = 'NGN'), 67500000::bigint, 'transfers net to zero across own accounts');

-- Integrity rules
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, to_wallet_id, original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'transfer', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', 100, 'NGN', 100, 90, 100, 'NGN', 'x') $$,
  '23514', 'Both sides of a same-currency transfer must have the same amount', 'same-currency transfer amounts must match');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, to_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'savings_contribution', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002', (select v from fx where k='savings'), 100, 'NGN', 100, 100, 100, 'NGN', 'x') $$,
  '23514', 'Savings contributions must go to a savings account', 'savings must go to a savings wallet');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', (select v from fx where k='salary'), 100, 'NGN', 100, 100, 'NGN', 'x') $$,
  '23514', 'That category does not fit this type of transaction', 'expense cannot use an income category');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', 100, 'NGN', 100, 100, 'NGN', 'x') $$,
  '23514', null, 'expense needs a category');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', (select v from fx where k='food'), 0, 'NGN', 0, 0, 'NGN', 'x') $$,
  '23514', null, 'zero amounts rejected');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', (select v from fx where k='food'), -500, 'NGN', -500, 0, 'NGN', 'x') $$,
  '23514', null, 'negative amounts rejected');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', (select v from fx where k='food'), 100, 'NGN', 100, 100, 'USD', 'x') $$,
  '23514', 'Base currency must match the workspace currency', 'base currency must be the workspace currency');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, to_wallet_id, category_id, original_amount_minor, original_currency, to_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'income', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000004', (select v from fx where k='salary'), 100, 'NGN', 100, 100, 'NGN', 'x') $$,
  '23514', 'Income cannot be paid into a loan account', 'income cannot go into a loan');
select throws_ok($$ update public.profiles set base_currency = 'USD' $$, '23514', 'Your preferred currency cannot be changed after transactions have been recorded', 'base currency locked once transactions exist');
select throws_ok($$ update public.wallets set currency = 'USD' where id = '10000000-0000-0000-0000-000000000002' $$, '23514', null, 'wallet currency locked once used');
select throws_ok($$ delete from public.wallets where id = '10000000-0000-0000-0000-000000000002' $$, '23503', null, 'a wallet with transactions cannot be deleted');

-- Cross-tenant: A cannot use B's wallet or category, even by id
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '20000000-0000-0000-0000-000000000001', (select v from fx where k='food'), 100, 'NGN', 100, 100, 'NGN', 'x') $$,
  '23503', 'Account not found', 'cannot spend from another user''s wallet');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='ws'), 'expense', '2026-03-02', 'x', '10000000-0000-0000-0000-000000000001', (select v from fx where k='bfood'), 100, 'NGN', 100, 100, 'NGN', 'x') $$,
  '23503', 'Category not found', 'cannot use another user''s category');
select throws_ok($$ insert into public.transactions (workspace_id, kind, occurred_on, description, from_wallet_id, category_id, original_amount_minor, original_currency, from_amount_minor, base_amount_minor, base_currency, dedupe_hash)
  values ((select v from fx where k='wsb'), 'expense', '2026-03-02', 'x', '20000000-0000-0000-0000-000000000001', (select v from fx where k='bfood'), 100, 'NGN', 100, 100, 'NGN', 'x') $$,
  '42501', null, 'cannot insert into another workspace');

-- Recurring: monthly on the 31st clamps to month end and keeps the anchor
reset role;
insert into public.recurring_rules (workspace_id, template, frequency, start_on, next_run_on, created_by)
values ((select v from fx where k='ws'), jsonb_build_object('kind','expense','description','Rent','from_wallet_id','10000000-0000-0000-0000-000000000001',
  'category_id',(select v from fx where k='food'),'original_amount_minor',1000,'original_currency','NGN','from_amount_minor',1000,'base_amount_minor',1000,'base_currency','NGN'),
  'monthly', '2026-01-31', '2026-01-31', 'aaaaaaaa-0000-0000-0000-000000000001');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}';
select is(public.run_due_recurring('2026-04-30'), 4, 'four occurrences created up to and including 30 April');
select results_eq($$ select occurred_on from public.transactions where description = 'Rent' order by occurred_on $$,
  $$ values ('2026-01-31'::date), ('2026-02-28'::date), ('2026-03-31'::date), ('2026-04-30'::date) $$, 'month-end anchoring: 31 Jan, 28 Feb, 31 Mar, 30 Apr');
select is((select next_run_on from public.recurring_rules limit 1), '2026-05-31'::date, 'next run returns to the 31st (31 May)');
select is(public.run_due_recurring('2026-05-30'), 0, 'running again before the next date creates nothing');

-- B sees none of A's ledger
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.transactions), 0, 'B sees no transactions of A');
select is((select count(*)::int from public.wallet_balances where workspace_id = (select v from fx where k='ws')), 0, 'B sees no balances of A');

select * from finish();
rollback;
