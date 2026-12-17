-- Phase 5: budgets, goal contributions and in-app alerts.

-------------------------------------------------------------------------------
-- Monthly budgets: one overall budget (category_id null) and any number of category budgets.
-- Amounts are in the workspace base currency.
-------------------------------------------------------------------------------
create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  category_id uuid references public.categories (id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0 and amount_minor <= 1000000000000000),
  alert_threshold_pct smallint not null default 80 check (alert_threshold_pct between 50 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index budgets_one_per_category on public.budgets (workspace_id, coalesce(category_id, '00000000-0000-0000-0000-000000000000'::uuid));

create or replace function private.check_budget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  cat_ws uuid; cat_kind text;
begin
  if new.category_id is not null then
    select workspace_id, applies_to into cat_ws, cat_kind from public.categories where id = new.category_id;
    if cat_ws is distinct from new.workspace_id then
      raise exception 'Category not found' using errcode = '23503';
    end if;
    if cat_kind <> 'expense' then
      raise exception 'Budgets can only be set for spending categories' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger budgets_check before insert or update on public.budgets for each row execute function private.check_budget();
create trigger budgets_touch before update on public.budgets for each row execute function private.touch_updated_at();
create trigger budgets_freeze_ws before update on public.budgets for each row execute function private.freeze_workspace_id();

-------------------------------------------------------------------------------
-- Goals: an optional starting amount, and manual contributions when no savings account is linked.
-------------------------------------------------------------------------------
alter table public.goals
  add column starting_minor bigint not null default 0 check (starting_minor >= 0),
  add column achieved_at timestamptz;

create table public.goal_contributions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  goal_id uuid not null references public.goals (id) on delete cascade,
  occurred_on date not null,
  -- Positive adds to the goal, negative takes money back out.
  amount_minor bigint not null check (amount_minor <> 0 and abs(amount_minor) <= 1000000000000000),
  note text check (length(note) <= 200),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index goal_contributions_goal on public.goal_contributions (goal_id, occurred_on);

create or replace function private.check_goal_contribution()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select workspace_id from public.goals where id = new.goal_id) is distinct from new.workspace_id then
    raise exception 'Goal not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger goal_contributions_check before insert or update on public.goal_contributions
  for each row execute function private.check_goal_contribution();

-- A linked account must belong to the same workspace and hold the goal's currency.
create or replace function private.check_goal_wallet()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  w_ws uuid; w_cur char(3);
begin
  if new.linked_wallet_id is not null then
    select workspace_id, currency into w_ws, w_cur from public.wallets where id = new.linked_wallet_id;
    if w_ws is distinct from new.workspace_id then
      raise exception 'Account not found' using errcode = '23503';
    end if;
    if w_cur <> new.currency then
      raise exception 'A linked account must use the goal''s currency' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger goals_wallet_check before insert or update on public.goals for each row execute function private.check_goal_wallet();

-------------------------------------------------------------------------------
-- In-app alerts. The unique key stops the same alert being raised twice for the same period.
-------------------------------------------------------------------------------
create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('budget_threshold', 'budget_exceeded', 'goal_achieved', 'goal_behind')),
  ref_id uuid not null,
  period_key text not null check (length(period_key) <= 20),
  title text not null check (length(title) <= 160),
  body text not null check (length(body) <= 600),
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (workspace_id, kind, ref_id, period_key)
);
create index alerts_unread on public.alerts (workspace_id, created_at desc) where read_at is null;

-------------------------------------------------------------------------------
-- Grants and RLS
-------------------------------------------------------------------------------
grant select, insert, update, delete on public.budgets, public.goal_contributions to authenticated;
grant select, insert on public.alerts to authenticated;
grant update (read_at) on public.alerts to authenticated;
grant all on public.budgets, public.goal_contributions, public.alerts to service_role;

alter table public.budgets enable row level security;
alter table public.goal_contributions enable row level security;
alter table public.alerts enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['budgets', 'goal_contributions', 'alerts'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using ((select private.is_workspace_member(workspace_id)))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check ((select private.can_write_workspace(workspace_id)))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)))', t);
    execute format('create policy %1$s_mfa on public.%1$s as restrictive for all to authenticated using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()))', t);
  end loop;
  foreach t in array array['budgets', 'goal_contributions'] loop
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using ((select private.can_write_workspace(workspace_id)))', t);
  end loop;
end $$;

-- The overall monthly budget from onboarding becomes the first budget row.
insert into public.budgets (workspace_id, amount_minor)
select w.id, p.monthly_budget_minor
from public.profiles p join public.workspaces w on w.created_by = p.user_id and w.kind = 'personal'
where p.monthly_budget_minor > 0
on conflict do nothing;

-- New sign-ups: keep the budgets table in step with the onboarding monthly budget.
create or replace function private.sync_overall_budget()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws uuid;
begin
  if new.monthly_budget_minor is distinct from old.monthly_budget_minor and coalesce(new.monthly_budget_minor, 0) > 0 then
    select id into ws from public.workspaces where created_by = new.user_id and kind = 'personal';
    if ws is not null and not exists (select 1 from public.budgets where workspace_id = ws and category_id is null) then
      insert into public.budgets (workspace_id, amount_minor) values (ws, new.monthly_budget_minor);
    end if;
  end if;
  return new;
end;
$$;
create trigger profiles_sync_budget after update of monthly_budget_minor on public.profiles
  for each row execute function private.sync_overall_budget();

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.alerts, public.budgets, public.goals, public.goal_contributions;
  end if;
end $$;
