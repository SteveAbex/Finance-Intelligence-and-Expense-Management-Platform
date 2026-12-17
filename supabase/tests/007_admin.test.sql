begin;
select plan(28);

-- Staff: a platform admin, an advisor and a super admin. Users: 25 in Kenya (22 consent to anonymous
-- statistics) and 19 consenting users in Ghana.
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('a0000000-0000-0000-0000-000000000001', 'padmin@example.com', '{"full_name":"Platform Admin"}', 'authenticated', 'authenticated'),
  ('a0000000-0000-0000-0000-000000000002', 'advisor@example.com', '{"full_name":"Advisor"}', 'authenticated', 'authenticated'),
  ('a0000000-0000-0000-0000-000000000003', 'super@example.com', '{"full_name":"Super"}', 'authenticated', 'authenticated');
insert into public.staff_roles (user_id, role) values
  ('a0000000-0000-0000-0000-000000000001', 'platform_admin'),
  ('a0000000-0000-0000-0000-000000000002', 'support_advisor'),
  ('a0000000-0000-0000-0000-000000000003', 'super_admin');

do $$
declare
  i int;
  uid uuid;
  ws uuid;
  cash uuid;
  sav uuid;
  cnt text;
begin
  for i in 1..44 loop
    uid := ('b0000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid;
    cnt := case when i <= 25 then 'KE' else 'GH' end;
    insert into auth.users (id, email, raw_user_meta_data, aud, role)
    values (uid, 'u' || i || '@example.com', jsonb_build_object('full_name', 'User ' || i), 'authenticated', 'authenticated');
    update public.profiles set onboarded_at = now(), country_code = cnt, base_currency = 'NGN', savings_target_pct = 20,
      income_frequency = case when i % 2 = 0 then 'monthly' else 'irregular' end, employment_status = 'employed'
    where user_id = uid;
    if i <= 22 or i > 25 then
      insert into public.consents (user_id, purpose, version, granted) values (uid, 'aggregate_analytics', '2026-12', true);
    end if;
    select id into ws from public.workspaces where created_by = uid;
    insert into public.wallets (workspace_id, name, type, currency) values (ws, 'Cash', 'cash', 'NGN') returning id into cash;
    insert into public.wallets (workspace_id, name, type, currency) values (ws, 'Savings', 'savings', 'NGN') returning id into sav;
    insert into public.budgets (workspace_id, category_id, amount_minor) values (ws, null, 3000000);
    insert into public.transactions (workspace_id, created_by, kind, occurred_on, description, category_id, to_wallet_id, to_amount_minor,
      original_amount_minor, original_currency, base_amount_minor, base_currency, dedupe_hash)
    values (ws, uid, 'income', '2026-11-25', 'Salary', (select id from public.categories where workspace_id = ws and name = 'Salary'), cash, 10000000,
      10000000, 'NGN', 10000000, 'NGN', 'i' || i);
    insert into public.transactions (workspace_id, created_by, kind, occurred_on, description, category_id, from_wallet_id, from_amount_minor,
      original_amount_minor, original_currency, base_amount_minor, base_currency, dedupe_hash)
    values (ws, uid, 'expense', '2026-11-26', 'Market', (select id from public.categories where workspace_id = ws and name = 'Groceries'), cash,
      case when i % 2 = 1 then 4000000 else 2000000 end, case when i % 2 = 1 then 4000000 else 2000000 end, 'NGN',
      case when i % 2 = 1 then 4000000 else 2000000 end, 'NGN', 'e' || i);
    if i <= 5 then
      insert into public.transactions (workspace_id, created_by, kind, occurred_on, description, category_id, from_wallet_id, from_amount_minor,
        original_amount_minor, original_currency, base_amount_minor, base_currency, dedupe_hash)
      values (ws, uid, 'expense', '2026-11-27', 'Cinema', (select id from public.categories where workspace_id = ws and name = 'Entertainment'), cash,
        500000, 500000, 'NGN', 500000, 'NGN', 'f' || i);
    end if;
    -- A transfer to savings counts as saving, never as an expense.
    insert into public.transactions (workspace_id, created_by, kind, occurred_on, description, from_wallet_id, from_amount_minor, to_wallet_id, to_amount_minor,
      original_amount_minor, original_currency, base_amount_minor, base_currency, dedupe_hash)
    values (ws, uid, 'savings_contribution', '2026-11-28', 'Save', cash, 1000000, sav, 1000000, 1000000, 'NGN', 1000000, 'NGN', 's' || i);
  end loop;
end;
$$;

create temp table ids as select
  'b0000000-0000-0000-0000-000000000001'::uuid as user1,
  (select id from public.workspaces where created_by = 'b0000000-0000-0000-0000-000000000001') as ws1;
grant select on ids to authenticated;

set local role authenticated;

-- Ordinary users
select set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.my_staff_role()), 0, 'an ordinary user has no staff role');
select throws_ok($q$select public.admin_platform_overview('2026-11-01', '2026-11-30')$q$, '42501', null, 'ordinary users cannot read platform analytics');
select throws_ok($q$select public.admin_behaviour('2026-11-01', '2026-11-30')$q$, '42501', null, 'ordinary users cannot read behaviour analytics');
select throws_ok($q$select * from public.advisor_list_grants()$q$, '42501', null, 'ordinary users cannot list advisory grants');
select throws_ok($q$select * from public.staff_roles$q$, '42501', null, 'staff roles are not readable by users');
select throws_ok($q$select public.admin_set_staff_role('u2@example.com', 'super_admin')$q$, '42501', null, 'users cannot make themselves staff');
select throws_ok($q$select public.record_activity('admin')$q$, '23514', null, 'activity areas are a fixed list');
select lives_ok($q$select public.record_activity('home')$q$, 'activity is recorded');
select throws_ok($q$select * from public.user_activity$q$, '42501', null, 'activity rows are not readable by users');

-- Advisory grants
select throws_ok($q$select public.grant_advisory_access('savings', 'report', 45)$q$, '22023', null, 'access lasts at most 30 days');
select throws_ok($q$insert into public.advisory_grants (user_id, workspace_id, purpose, scope, expires_at)
  values ('b0000000-0000-0000-0000-000000000001', (select ws1 from ids), 'savings', 'report', now() + interval '1 day')$q$, '42501', null, 'grants are only created through the consent function');
select lives_ok($q$select public.grant_advisory_access('budgeting', 'report', 7, 'old')$q$, 'a user can share a report');
select lives_ok($q$select public.grant_advisory_access('savings', 'report', 14, 'Help me save')$q$, 'a new grant replaces the old one');
select is((select count(*)::int from public.advisory_grants where revoked_at is null), 1, 'only one grant is active');

-- Platform admin
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select throws_ok($q$select public.admin_platform_overview('2026-11-01', '2026-11-30')$q$, '42501', null, 'staff need two-step verification');
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}', true);
select ok((public.admin_platform_overview('2026-11-01', '2026-11-30') ->> 'total_users')::int >= 47, 'platform admin sees platform totals');
select is(public.admin_behaviour('2026-11-01', '2026-11-30', 'GH') ->> 'suppressed', 'true', 'a group of 19 is suppressed');
select is((public.admin_behaviour('2026-11-01', '2026-11-30', 'KE') ->> 'cohort')::int, 22, 'only consenting users are counted');
select is(public.admin_behaviour('2026-11-01', '2026-11-30', 'KE') -> 'categories',
  '[{"users": 22, "category": "Food and groceries", "share_of_users": 1.0000, "avg_share_of_spend": 0.9667}]'::jsonb,
  'categories with fewer than 20 users are hidden; subcategories roll up to their top-level category');
select is(public.admin_behaviour('2026-11-01', '2026-11-30', 'KE') -> 'savings' ->> 'median_rate', '0.1000', 'median savings rate 10,000 / 100,000');
select is(public.admin_behaviour('2026-11-01', '2026-11-30', 'KE') -> 'budgets' -> 0 ->> 'share_exceeding', '0.5000', '11 of 22 went over a 30,000 budget');
select throws_ok($q$select * from public.advisor_list_grants()$q$, '42501', null, 'platform admins cannot see advisory grants');
select throws_ok($q$select public.admin_set_staff_role('u2@example.com', 'platform_admin')$q$, '42501', null, 'platform admins cannot manage staff');

-- Advisor
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select purpose from public.advisor_list_grants()), 'savings', 'the advisor sees the active grant');
select throws_ok($q$select * from public.advisor_transactions((select id from public.advisor_list_grants()), '2026-11-01', '2026-11-30')$q$, '42501', null,
  'transactions need a grant that includes them');

-- The view is audited and the user can see the record of it.
select is((select user_id from public.advisor_open_grant((select id from public.advisor_list_grants()))), 'b0000000-0000-0000-0000-000000000001'::uuid, 'the advisor opens an active grant');
select set_config('request.jwt.claims', '{"sub":"b0000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}', true);
select is((select count(*)::int from public.audit_log where action = 'advisory.report_viewed' and actor_role = 'support_advisor'), 1, 'the user sees that an advisor viewed the report');
select public.revoke_advisory_access((select id from public.advisory_grants where revoked_at is null));
select set_config('request.jwt.claims', '{"sub":"a0000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select is((select count(*)::int from public.advisor_list_grants()), 0, 'a revoked grant disappears for the advisor');

select * from finish();
rollback;
