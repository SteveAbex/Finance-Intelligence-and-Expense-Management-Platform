-- RLS and provisioning tests for Phase 2 tables. Run with: npx supabase test db
begin;
create extension if not exists pgtap with schema extensions;
select plan(47);

-- Two users and one staff user, created the way Auth creates them (trigger provisions the rest).
insert into auth.users (id, email, raw_user_meta_data, aud, role)
values
  ('11111111-1111-1111-1111-111111111111', 'ada@example.com', '{"full_name":"Ada Obi"}', 'authenticated', 'authenticated'),
  ('22222222-2222-2222-2222-222222222222', 'bola@example.com', '{"full_name":"Bola Ade"}', 'authenticated', 'authenticated'),
  ('33333333-3333-3333-3333-333333333333', 'staff@example.com', '{"full_name":"Staff"}', 'authenticated', 'authenticated');
insert into public.staff_roles (user_id, role) values ('33333333-3333-3333-3333-333333333333', 'platform_admin');

-- Provisioning --------------------------------------------------------------
select is((select full_name from public.profiles where user_id = '11111111-1111-1111-1111-111111111111'), 'Ada Obi', 'profile created with name from sign-up');
select is((select count(*)::int from public.workspaces where created_by = '11111111-1111-1111-1111-111111111111'), 1, 'one personal workspace created');
select is((select role from public.workspace_members m join public.workspaces w on w.id = m.workspace_id
           where w.created_by = '11111111-1111-1111-1111-111111111111'), 'owner', 'user is owner of own workspace');
select is((select count(*)::int from public.categories c join public.workspaces w on w.id = c.workspace_id
           where w.created_by = '11111111-1111-1111-1111-111111111111' and c.parent_id is null), 24, '24 starter top-level categories');
select is((select count(*)::int from public.categories c join public.workspaces w on w.id = c.workspace_id
           where w.created_by = '11111111-1111-1111-1111-111111111111' and c.parent_id is not null), 9, '9 starter subcategories');
select is((select count(*)::int from public.notification_preferences where user_id = '11111111-1111-1111-1111-111111111111'), 7, '7 default notification preferences');
select is((select count(*)::int from public.audit_log where target_user_id = '11111111-1111-1111-1111-111111111111' and action = 'account.created'), 1, 'account creation audited');

-- Bola's wallet, created as superuser for setup
insert into public.wallets (id, workspace_id, name, type, currency, opening_balance_minor)
select 'bbbbbbbb-0000-0000-0000-000000000001', w.id, 'GTBank', 'bank', 'NGN', 50000000
from public.workspaces w where w.created_by = '22222222-2222-2222-2222-222222222222';

select set_config('test.bola_ws', (select id::text from public.workspaces where created_by = '22222222-2222-2222-2222-222222222222'), true);

-- Act as Ada ---------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","aal":"aal1"}';

select is((select count(*)::int from public.profiles), 1, 'Ada sees only her own profile');
select is((select count(*)::int from public.workspaces), 1, 'Ada sees only her workspace');
select is((select count(*)::int from public.workspace_members), 1, 'Ada sees only her membership');
select is((select count(*)::int from public.wallets), 0, 'Ada cannot see Bola''s wallet');
select is((select count(*)::int from public.categories c where c.workspace_id not in (select id from public.workspaces)), 0, 'Ada sees no foreign categories');
select is((select count(*)::int from public.notification_preferences), 7, 'Ada sees only her notification prefs');
select is((select count(*)::int from public.audit_log), 1, 'Ada sees only audit rows about herself');

-- Ada can manage her own data
select lives_ok($$
  insert into public.wallets (workspace_id, name, type, currency, opening_balance_minor)
  select id, 'Cash', 'cash', 'NGN', 2500000 from public.workspaces limit 1
$$, 'Ada can create a wallet in her workspace');
select lives_ok($$
  insert into public.categories (workspace_id, name, applies_to, is_essential)
  select id, 'Generator fuel', 'expense', true from public.workspaces limit 1
$$, 'Ada can create a custom category');
select lives_ok($$
  insert into public.categories (workspace_id, parent_id, name, applies_to)
  select c.workspace_id, c.id, 'Diesel', 'expense' from public.categories c where c.name = 'Generator fuel'
$$, 'Ada can create a subcategory');
select throws_ok($$
  insert into public.categories (workspace_id, parent_id, name, applies_to)
  select c.workspace_id, c.id, 'Too deep', 'expense' from public.categories c where c.name = 'Diesel'
$$, '23514', 'Subcategories can only be one level deep', 'third level is rejected');
select throws_ok($$
  insert into public.categories (workspace_id, parent_id, name, applies_to)
  select c.workspace_id, c.id, 'Wrong kind', 'income' from public.categories c where c.name = 'Generator fuel'
$$, '23514', 'Subcategory must match its parent type', 'subcategory kind must match parent');
select throws_ok($$
  insert into public.categories (workspace_id, name, applies_to)
  select id, 'generator FUEL ', 'expense' from public.workspaces limit 1
$$, '23505', null, 'duplicate category name (case and space insensitive) rejected');
select lives_ok($$ update public.profiles set base_currency = 'NGN', country_code = 'NG' $$, 'Ada can update her profile');
select is((select base_currency::text from public.workspaces), 'NGN', 'workspace currency follows profile');
select lives_ok($$ select public.log_user_event('auth.signed_in', '{}'::jsonb) $$, 'Ada can log her own security event');
select throws_ok($$ select public.log_user_event('admin.anything', '{}'::jsonb) $$, '22023', 'Unknown event', 'arbitrary audit events rejected');

-- Ada cannot touch Bola's data or tenancy
select throws_ok($$
  insert into public.wallets (workspace_id, name, type, currency)
  values (current_setting('test.bola_ws')::uuid, 'Sneaky', 'cash', 'NGN')
$$, '42501', null, 'insert into Bola''s workspace by explicit id is blocked');
select throws_ok($$
  insert into public.wallets (workspace_id, name, type, currency)
  values ((select workspace_id from public.workspace_members where user_id = '11111111-1111-1111-1111-111111111111'), 'Mine', 'cash', 'NGN'),
         ('00000000-0000-0000-0000-00000000dead', 'Ghost', 'cash', 'NGN')
$$, '42501', null, 'insert with an unknown workspace id is blocked');
select is_empty($$ update public.wallets set name = 'Hacked' where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning id $$, 'Ada cannot update Bola''s wallet');
select is_empty($$ delete from public.wallets where id = 'bbbbbbbb-0000-0000-0000-000000000001' returning id $$, 'Ada cannot delete Bola''s wallet');
select is_empty($$ update public.profiles set full_name = 'x' where user_id = '22222222-2222-2222-2222-222222222222' returning user_id $$, 'Ada cannot update Bola''s profile');
select throws_ok($$ insert into public.workspace_members (workspace_id, user_id) select w.id, '11111111-1111-1111-1111-111111111111' from public.workspaces w $$,
  '42501', null, 'Ada cannot add memberships');
select throws_ok($$ select * from public.staff_roles $$, '42501', null, 'Ada cannot read staff roles');
select throws_ok($$ insert into public.staff_roles (user_id, role) values ('11111111-1111-1111-1111-111111111111', 'super_admin') $$, '42501', null, 'Ada cannot make herself staff');
select throws_ok($$ insert into public.audit_log (actor_role, action) values ('user', 'x.y') $$, '42501', null, 'Ada cannot write audit rows directly');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'Ada cannot delete audit rows');
select throws_ok($$ insert into public.consents (user_id, purpose, version, granted) values ('22222222-2222-2222-2222-222222222222', 'terms', '1', true) $$,
  '42501', null, 'Ada cannot record consent for Bola');
select lives_ok($$ insert into public.consents (user_id, purpose, version, granted) values ('11111111-1111-1111-1111-111111111111', 'ai_insights', '1', true) $$, 'Ada can record her own consent');
select throws_ok($$ update public.consents set granted = false $$, '42501', null, 'consent history is append-only');
select throws_ok($$ update public.wallets set workspace_id = '00000000-0000-0000-0000-00000000dead' where name = 'Cash' $$, null, null, 'workspace_id cannot be moved');

-- MFA step-up: give Ada a verified factor; with an aal1 session she loses access to financial tables.
reset role;
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'phone', 'totp', 'verified', now(), now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.wallets), 0, 'aal1 session with MFA enrolled sees no wallets');
select is((select count(*)::int from public.profiles), 0, 'aal1 session with MFA enrolled sees no profile');
set local request.jwt.claims = '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","aal":"aal2"}';
select is((select count(*)::int from public.wallets), 1, 'aal2 session sees her wallet');

-- Staff user has no special access to individual data through the app role
set local request.jwt.claims = '{"sub":"33333333-3333-3333-3333-333333333333","role":"authenticated","aal":"aal1"}';
select is((select count(*)::int from public.wallets w where w.id = 'bbbbbbbb-0000-0000-0000-000000000001'), 0, 'platform admin cannot read a user''s wallet');
select is((select count(*)::int from public.profiles where user_id <> '33333333-3333-3333-3333-333333333333'), 0, 'platform admin cannot read other profiles');

-- Anonymous visitors
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select is((select count(*)::int from public.currencies) > 0, true, 'anon can read currency list');
select throws_ok($$ select * from public.profiles $$, '42501', null, 'anon cannot read profiles');

-- Account deletion cascades and anonymises audit
reset role;
delete from auth.users where id = '22222222-2222-2222-2222-222222222222';
select is((select count(*)::int from public.wallets where id = 'bbbbbbbb-0000-0000-0000-000000000001'), 0, 'deleting the account deletes wallets');
select is((select count(*)::int from public.audit_log where target_user_id = '22222222-2222-2222-2222-222222222222' or actor_id = '22222222-2222-2222-2222-222222222222'), 0, 'no audit row keeps the deleted user id');

select * from finish();
rollback;
