-- Phase 2: identity, tenancy, profile, categories, wallets, goals, consents, audit.
-- Tenant = workspace. Every tenant table carries workspace_id and is protected by RLS.
-- Money is bigint minor units with an ISO 4217 currency beside it.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;

-------------------------------------------------------------------------------
-- Reference data
-------------------------------------------------------------------------------
create table public.currencies (
  code char(3) primary key check (code ~ '^[A-Z]{3}$'),
  name text not null,
  symbol text not null,
  minor_units smallint not null check (minor_units between 0 and 4)
);

insert into public.currencies (code, name, symbol, minor_units) values
  ('NGN', 'Nigerian naira', '₦', 2),
  ('USD', 'US dollar', '$', 2),
  ('GBP', 'British pound', '£', 2),
  ('EUR', 'Euro', '€', 2),
  ('GHS', 'Ghanaian cedi', 'GH₵', 2),
  ('KES', 'Kenyan shilling', 'KSh', 2),
  ('ZAR', 'South African rand', 'R', 2),
  ('XOF', 'West African CFA franc', 'CFA', 0),
  ('CAD', 'Canadian dollar', 'CA$', 2),
  ('AED', 'UAE dirham', 'AED', 2);

-------------------------------------------------------------------------------
-- Identity and tenancy
-------------------------------------------------------------------------------
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 120),
  country_code char(2) check (country_code ~ '^[A-Z]{2}$'),
  base_currency char(3) references public.currencies (code),
  time_zone text not null default 'Africa/Lagos' check (length(time_zone) <= 64),
  locale text not null default 'en-NG' check (length(locale) <= 16),
  fy_start_month smallint not null default 1 check (fy_start_month between 1 and 12),
  income_frequency text check (income_frequency in ('weekly', 'biweekly', 'monthly', 'irregular')),
  income_sources text[] not null default '{}',
  employment_status text check (employment_status in
    ('employed', 'self_employed', 'business_owner', 'freelancer', 'student', 'unemployed', 'retired', 'other')),
  budget_method text check (budget_method in ('category_limits', 'fifty_thirty_twenty', 'zero_based', 'none')),
  monthly_budget_minor bigint check (monthly_budget_minor >= 0),
  savings_target_pct numeric(5, 2) check (savings_target_pct between 0 and 100),
  report_frequency text not null default 'monthly' check (report_frequency in ('weekly', 'monthly', 'quarterly')),
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  onboarded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (array_length(income_sources, 1) is null or array_length(income_sources, 1) <= 12)
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'personal' check (kind in ('personal', 'household')),
  name text not null check (length(name) between 1 and 80),
  base_currency char(3) references public.currencies (code),
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index workspaces_one_personal_per_user on public.workspaces (created_by) where kind = 'personal';

create table public.workspace_members (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'owner' check (role in ('owner', 'editor', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user on public.workspace_members (user_id);

create table public.staff_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null check (role in ('support_advisor', 'platform_admin', 'super_admin')),
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now()
);

-------------------------------------------------------------------------------
-- Ledger setup: categories and wallets
-------------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  parent_id uuid references public.categories (id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 60),
  -- income/expense categories are chosen on transactions of that kind; savings, investment and
  -- debt categories label transfers to those wallets and are never counted as spending.
  applies_to text not null check (applies_to in ('income', 'expense', 'savings', 'investment', 'debt')),
  is_essential boolean,
  is_fixed boolean,
  icon text check (length(icon) <= 32),
  color text check (color ~ '^#[0-9a-fA-F]{6}$'),
  sort_order int not null default 0,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index categories_unique_name
  on public.categories (workspace_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(btrim(name)));
create index categories_workspace on public.categories (workspace_id, applies_to, sort_order);

create table public.wallets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 60),
  type text not null check (type in ('cash', 'bank', 'savings', 'digital_wallet', 'credit_card', 'loan', 'investment')),
  currency char(3) not null references public.currencies (code),
  -- For cash/bank/savings/digital/investment: amount held. For credit_card/loan: amount owed.
  opening_balance_minor bigint not null default 0 check (opening_balance_minor between -1000000000000000 and 1000000000000000),
  opening_date date not null default current_date,
  institution text check (length(institution) <= 80),
  -- loan details captured at onboarding (debt obligations)
  monthly_repayment_minor bigint check (monthly_repayment_minor >= 0),
  interest_rate_pct numeric(6, 3) check (interest_rate_pct between 0 and 1000),
  external_ref text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index wallets_unique_name on public.wallets (workspace_id, lower(btrim(name)));

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  type text not null check (type in ('emergency_fund', 'rent', 'education', 'travel', 'business_capital',
    'debt_reduction', 'long_term_savings', 'major_purchase', 'other')),
  target_minor bigint not null check (target_minor > 0),
  currency char(3) not null references public.currencies (code),
  target_date date,
  linked_wallet_id uuid references public.wallets (id) on delete set null,
  contribution_frequency text check (contribution_frequency in ('weekly', 'monthly')),
  status text not null default 'active' check (status in ('active', 'achieved', 'paused', 'abandoned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index goals_workspace on public.goals (workspace_id);

-------------------------------------------------------------------------------
-- Notifications preferences (captured at onboarding; delivery is Phase 7)
-------------------------------------------------------------------------------
create table public.notification_preferences (
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('daily_summary', 'weekly_summary', 'monthly_summary', 'budget_alert',
    'unusual_transaction', 'upcoming_recurring', 'quarterly_report')),
  enabled boolean not null default true,
  channels text[] not null default '{in_app}' check (channels <@ array['in_app', 'email', 'push']::text[]),
  send_at time,
  threshold_minor bigint check (threshold_minor >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, type)
);

-------------------------------------------------------------------------------
-- Privacy: consents (append-only history), data requests, audit log
-------------------------------------------------------------------------------
create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  purpose text not null check (purpose in ('terms', 'privacy_policy', 'marketing_email', 'ai_insights',
    'aggregate_analytics', 'whatsapp_summaries')),
  version text not null check (length(version) <= 20),
  granted boolean not null,
  recorded_at timestamptz not null default now()
);
create index consents_user_purpose on public.consents (user_id, purpose, recorded_at desc);

create view public.current_consents with (security_invoker = true) as
  select distinct on (user_id, purpose) user_id, purpose, version, granted, recorded_at
  from public.consents
  order by user_id, purpose, recorded_at desc;

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('export', 'deletion', 'rectification')),
  status text not null default 'completed' check (status in ('received', 'in_progress', 'completed', 'rejected')),
  requested_at timestamptz not null default now(),
  completed_at timestamptz
);

-- No foreign keys: rows must survive account deletion (ids are replaced by a hash on delete).
create table public.audit_log (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role text not null check (actor_role in ('user', 'support_advisor', 'platform_admin', 'super_admin', 'system')),
  action text not null check (action ~ '^[a-z_]+\.[a-z_]+$'),
  target_user_id uuid,
  target_type text,
  target_id uuid,
  details jsonb not null default '{}'::jsonb
);
create index audit_log_target_user on public.audit_log (target_user_id, occurred_at desc);

-------------------------------------------------------------------------------
-- Helpers
-------------------------------------------------------------------------------
create or replace function private.is_workspace_member(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid())
  );
$$;

create or replace function private.can_write_workspace(ws uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
    where m.workspace_id = ws and m.user_id = (select auth.uid()) and m.role in ('owner', 'editor')
  );
$$;

-- True when the session satisfies MFA: either the user has no verified factor, or the JWT is aal2.
create or replace function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;

revoke all on function private.is_workspace_member(uuid), private.can_write_workspace(uuid), private.mfa_satisfied() from public;
grant execute on function private.is_workspace_member(uuid), private.can_write_workspace(uuid), private.mfa_satisfied() to authenticated;

create or replace function private.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();
create trigger categories_touch before update on public.categories for each row execute function private.touch_updated_at();
create trigger wallets_touch before update on public.wallets for each row execute function private.touch_updated_at();
create trigger goals_touch before update on public.goals for each row execute function private.touch_updated_at();

-- A subcategory must live in the same workspace as its parent, share its applies_to, and only two levels deep.
create or replace function private.check_category_parent()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  if new.parent_id is null then
    return new;
  end if;
  if new.parent_id = new.id then
    raise exception 'A category cannot be its own parent' using errcode = '23514';
  end if;
  select workspace_id, applies_to, parent_id into p from public.categories where id = new.parent_id;
  if not found or p.workspace_id <> new.workspace_id then
    raise exception 'Parent category not found' using errcode = '23503';
  end if;
  if p.parent_id is not null then
    raise exception 'Subcategories can only be one level deep' using errcode = '23514';
  end if;
  if p.applies_to <> new.applies_to then
    raise exception 'Subcategory must match its parent type' using errcode = '23514';
  end if;
  if exists (select 1 from public.categories c where c.parent_id = new.id) and new.parent_id is not null then
    raise exception 'A category with subcategories cannot become a subcategory' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger categories_parent_check before insert or update of parent_id, applies_to, workspace_id
  on public.categories for each row execute function private.check_category_parent();

-- Workspace id on a row can never be changed after insert (prevents moving data across tenants).
create or replace function private.freeze_workspace_id()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.workspace_id <> old.workspace_id then
    raise exception 'workspace_id cannot be changed' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger categories_freeze_ws before update on public.categories for each row execute function private.freeze_workspace_id();
create trigger wallets_freeze_ws before update on public.wallets for each row execute function private.freeze_workspace_id();
create trigger goals_freeze_ws before update on public.goals for each row execute function private.freeze_workspace_id();

-- Starter categories from the product brief, copied into each new workspace.
create or replace function private.seed_default_categories(ws uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  parent uuid;
  r record;
begin
  for r in
    select * from (values
      -- name, applies_to, essential, fixed, sort, subcategories
      ('Salary', 'income', null::boolean, null::boolean, 10, null::text[]),
      ('Business income', 'income', null, null, 20, null),
      ('Freelance income', 'income', null, null, 30, null),
      ('Gifts', 'income', null, null, 40, null),
      ('Grants', 'income', null, null, 50, null),
      ('Dividends', 'income', null, null, 60, null),
      ('Other income', 'income', null, null, 70, null),
      ('Food and groceries', 'expense', true, false, 100, array['Groceries', 'Eating out']),
      ('Transportation', 'expense', true, false, 110, array['Fuel', 'Ride-hailing', 'Public transport']),
      ('Rent and accommodation', 'expense', true, true, 120, null),
      ('Utilities', 'expense', true, false, 130, array['Electricity', 'Water', 'Internet and data', 'Airtime']),
      ('Healthcare', 'expense', true, false, 140, null),
      ('Education', 'expense', true, false, 150, null),
      ('Entertainment', 'expense', false, false, 160, null),
      ('Shopping', 'expense', false, false, 170, null),
      ('Subscriptions', 'expense', false, true, 180, null),
      ('Family support', 'expense', true, false, 190, null),
      ('Religious contributions', 'expense', null, false, 200, null),
      ('Business expenses', 'expense', null, false, 210, null),
      ('Debt cost (interest and fees)', 'expense', true, false, 220, null),
      ('Miscellaneous', 'expense', false, false, 230, null),
      ('Savings', 'savings', null, null, 300, null),
      ('Investments', 'investment', null, null, 310, null),
      ('Debt repayment', 'debt', true, true, 320, null)
    ) as t(name, applies_to, essential, fixed, sort, subs)
  loop
    insert into public.categories (workspace_id, name, applies_to, is_essential, is_fixed, sort_order)
    values (ws, r.name, r.applies_to, r.essential, r.fixed, r.sort)
    returning id into parent;
    if r.subs is not null then
      insert into public.categories (workspace_id, parent_id, name, applies_to, is_essential, is_fixed, sort_order)
      select ws, parent, s.name, r.applies_to, r.essential, r.fixed, s.ord::int
      from unnest(r.subs) with ordinality as s(name, ord);
    end if;
  end loop;
end;
$$;
revoke all on function private.seed_default_categories(uuid) from public;

-- New auth user: profile, personal workspace, owner membership, starter categories, default notifications.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
  name text := left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 120);
begin
  insert into public.profiles (user_id, full_name) values (new.id, name);
  insert into public.workspaces (name, created_by) values ('Personal', new.id) returning id into ws;
  insert into public.workspace_members (workspace_id, user_id, role) values (ws, new.id, 'owner');
  perform private.seed_default_categories(ws);
  insert into public.notification_preferences (user_id, type, enabled, channels, send_at)
  values
    (new.id, 'daily_summary', false, '{in_app}', '20:00'),
    (new.id, 'weekly_summary', true, '{in_app,email}', '18:00'),
    (new.id, 'monthly_summary', true, '{in_app,email}', '09:00'),
    (new.id, 'budget_alert', true, '{in_app,push}', null),
    (new.id, 'unusual_transaction', true, '{in_app,push}', null),
    (new.id, 'upcoming_recurring', true, '{in_app}', '08:00'),
    (new.id, 'quarterly_report', true, '{in_app,email}', '09:00');
  -- Terms and privacy policy accepted on the sign-up form (version passed in user metadata).
  if new.raw_user_meta_data ? 'terms_version' then
    insert into public.consents (user_id, purpose, version, granted)
    values (new.id, 'terms', left(new.raw_user_meta_data ->> 'terms_version', 20), true),
           (new.id, 'privacy_policy', left(new.raw_user_meta_data ->> 'terms_version', 20), true);
  end if;
  insert into public.audit_log (actor_id, actor_role, action, target_user_id, target_type, target_id)
  values (new.id, 'user', 'account.created', new.id, 'user', new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Deleted auth user: keep audit history but replace identifiers with a one-way hash.
create or replace function private.handle_user_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hashed uuid := extensions.uuid_generate_v5('6ba7b811-9dad-11d1-80b4-00c04fd430c8'::uuid, 'deleted-user:' || old.id::text);
begin
  update public.audit_log set target_user_id = hashed where target_user_id = old.id;
  update public.audit_log set actor_id = hashed where actor_id = old.id;
  insert into public.audit_log (actor_id, actor_role, action, target_user_id, target_type)
  values (hashed, 'system', 'account.deleted', hashed, 'user');
  return old;
end;
$$;
create trigger on_auth_user_deleted after delete on auth.users
  for each row execute function private.handle_user_deleted();

-- Called by the app (as the signed-in user) to record user-initiated security events.
create or replace function public.log_user_event(event text, details jsonb default '{}'::jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  if event not in ('auth.signed_in', 'auth.signed_out', 'auth.signed_out_everywhere', 'auth.password_changed',
                   'auth.mfa_enrolled', 'auth.mfa_removed', 'profile.updated', 'onboarding.completed',
                   'data.exported', 'consent.changed') then
    raise exception 'Unknown event' using errcode = '22023';
  end if;
  if pg_column_size(details) > 2000 then
    raise exception 'Details too large' using errcode = '22023';
  end if;
  insert into public.audit_log (actor_id, actor_role, action, target_user_id, target_type, target_id, details)
  values ((select auth.uid()), 'user', event, (select auth.uid()), 'user', (select auth.uid()), details);
end;
$$;
revoke all on function public.log_user_event(text, jsonb) from public, anon;
grant execute on function public.log_user_event(text, jsonb) to authenticated;

-- Keep the personal workspace currency in step with the profile's base currency.
create or replace function private.sync_workspace_currency()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.base_currency is distinct from old.base_currency then
    update public.workspaces set base_currency = new.base_currency
    where created_by = new.user_id and kind = 'personal';
  end if;
  return new;
end;
$$;
create trigger profiles_sync_currency after update of base_currency on public.profiles
  for each row execute function private.sync_workspace_currency();

-------------------------------------------------------------------------------
-- Grants (Data API does not auto-expose tables; grant only what the app uses)
-------------------------------------------------------------------------------
grant select on public.currencies to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select on public.workspaces to authenticated;
grant update (name) on public.workspaces to authenticated;
grant select on public.workspace_members to authenticated;
grant select, insert, update, delete on public.categories, public.wallets, public.goals to authenticated;
grant select, update on public.notification_preferences to authenticated;
grant select, insert on public.consents to authenticated;
grant select on public.current_consents to authenticated;
grant select, insert on public.data_requests to authenticated;
grant select on public.audit_log to authenticated;
-- staff_roles: no grants to anon/authenticated; managed by service role only.
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Profiles: users may not change their own identity key or onboarding timestamp ordering beyond these columns.
revoke update on public.profiles from authenticated;
grant update (full_name, country_code, base_currency, time_zone, locale, fy_start_month, income_frequency,
  income_sources, employment_status, budget_method, monthly_budget_minor, savings_target_pct, report_frequency,
  theme, onboarded_at) on public.profiles to authenticated;
revoke update on public.notification_preferences from authenticated;
grant update (enabled, channels, send_at, threshold_minor, updated_at) on public.notification_preferences to authenticated;

-------------------------------------------------------------------------------
-- Row Level Security
-------------------------------------------------------------------------------
alter table public.currencies enable row level security;
alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.staff_roles enable row level security;
alter table public.categories enable row level security;
alter table public.wallets enable row level security;
alter table public.goals enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.consents enable row level security;
alter table public.data_requests enable row level security;
alter table public.audit_log enable row level security;

create policy currencies_read on public.currencies for select to anon, authenticated using (true);

create policy profiles_own_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy profiles_own_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy workspaces_member_select on public.workspaces for select to authenticated
  using ((select private.is_workspace_member(id)));
create policy workspaces_owner_update on public.workspaces for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

create policy members_own_select on public.workspace_members for select to authenticated
  using (user_id = (select auth.uid()));

-- Tenant tables: read for members, write for owners/editors.
create policy categories_select on public.categories for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));
create policy categories_insert on public.categories for insert to authenticated
  with check ((select private.can_write_workspace(workspace_id)));
create policy categories_update on public.categories for update to authenticated
  using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)));
create policy categories_delete on public.categories for delete to authenticated
  using ((select private.can_write_workspace(workspace_id)));

create policy wallets_select on public.wallets for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));
create policy wallets_insert on public.wallets for insert to authenticated
  with check ((select private.can_write_workspace(workspace_id)));
create policy wallets_update on public.wallets for update to authenticated
  using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)));
create policy wallets_delete on public.wallets for delete to authenticated
  using ((select private.can_write_workspace(workspace_id)));

create policy goals_select on public.goals for select to authenticated
  using ((select private.is_workspace_member(workspace_id)));
create policy goals_insert on public.goals for insert to authenticated
  with check ((select private.can_write_workspace(workspace_id)));
create policy goals_update on public.goals for update to authenticated
  using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)));
create policy goals_delete on public.goals for delete to authenticated
  using ((select private.can_write_workspace(workspace_id)));

create policy notif_own_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notif_own_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy consents_own_select on public.consents for select to authenticated
  using (user_id = (select auth.uid()));
create policy consents_own_insert on public.consents for insert to authenticated
  with check (user_id = (select auth.uid()));

create policy data_requests_own_select on public.data_requests for select to authenticated
  using (user_id = (select auth.uid()));
create policy data_requests_own_insert on public.data_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and type = 'export');

-- Users can see the audit trail about themselves (who accessed what, when).
create policy audit_own_select on public.audit_log for select to authenticated
  using (target_user_id = (select auth.uid()));

-- MFA enforcement: once a user has a verified factor, financial tables need an aal2 session.
create policy categories_mfa on public.categories as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy wallets_mfa on public.wallets as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy goals_mfa on public.goals as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy profiles_mfa on public.profiles as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
