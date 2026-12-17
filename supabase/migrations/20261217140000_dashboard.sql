-- Phase 4: dashboard aggregation and live updates.
-- Both functions run as the caller (security invoker), so row-level security limits them to the caller's workspace.

-------------------------------------------------------------------------------
-- Ledger rows summed per day and per dimension the dashboard slices by.
-- The output has the same shape as a transaction row for the metrics code (amounts are sums).
-------------------------------------------------------------------------------
create or replace function public.ledger_summary(p_workspace uuid, p_from date, p_to date)
returns table (
  occurred_on date,
  kind text,
  category_id uuid,
  payment_method text,
  is_essential boolean,
  is_fixed boolean,
  from_wallet_id uuid,
  to_wallet_id uuid,
  base_amount_minor bigint,
  base_interest_minor bigint,
  txn_count int
)
language sql
stable
security invoker
set search_path = ''
as $$
  select t.occurred_on, t.kind, t.category_id, t.payment_method,
         -- Per-transaction flags win; otherwise the category default applies.
         coalesce(t.is_essential, c.is_essential), coalesce(t.is_fixed, c.is_fixed),
         t.from_wallet_id, t.to_wallet_id,
         sum(t.base_amount_minor)::bigint, sum(coalesce(t.base_interest_minor, 0))::bigint, count(*)::int
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = p_workspace
    and t.deleted_at is null
    and t.status = 'posted'
    and t.occurred_on between p_from and p_to
    and p_to - p_from <= 3660
  group by 1, 2, 3, 4, 5, 6, 7, 8;
$$;
revoke all on function public.ledger_summary(uuid, date, date) from public, anon;
grant execute on function public.ledger_summary(uuid, date, date) to authenticated, service_role;

-------------------------------------------------------------------------------
-- Net movement per wallet per day (in the wallet's own currency) on or after a date.
-- Balance at the end of day D = current balance - movements on days after D.
-------------------------------------------------------------------------------
create or replace function public.wallet_daily_flows(p_workspace uuid, p_after date)
returns table (wallet_id uuid, occurred_on date, net_minor bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select m.wallet_id, m.occurred_on, sum(m.amount)::bigint
  from (
    select t.from_wallet_id as wallet_id, t.occurred_on,
           case when w.type in ('loan', 'credit_card') then t.from_amount_minor else -t.from_amount_minor end as amount
    from public.transactions t join public.wallets w on w.id = t.from_wallet_id
    where t.workspace_id = p_workspace and t.deleted_at is null and t.status = 'posted' and t.occurred_on > p_after
    union all
    select t.to_wallet_id, t.occurred_on,
           case when w.type in ('loan', 'credit_card') then -t.to_amount_minor else t.to_amount_minor end
    from public.transactions t join public.wallets w on w.id = t.to_wallet_id
    where t.workspace_id = p_workspace and t.deleted_at is null and t.status = 'posted' and t.occurred_on > p_after
  ) m
  group by 1, 2;
$$;
revoke all on function public.wallet_daily_flows(uuid, date) from public, anon;
grant execute on function public.wallet_daily_flows(uuid, date) to authenticated, service_role;

-------------------------------------------------------------------------------
-- Live updates: broadcast transaction and wallet changes over Realtime. Realtime applies the
-- same select policies, so a subscriber only receives rows from their own workspace.
-------------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.transactions, public.wallets;
  end if;
end $$;

-------------------------------------------------------------------------------
-- Starter categories: eating out and ride-hailing are discretionary, not essential like their parents.
-------------------------------------------------------------------------------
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
  -- Subcategories inherit their parent's flags; these are the exceptions.
  update public.categories set is_essential = false
  where workspace_id = ws and parent_id is not null and name in ('Eating out', 'Ride-hailing');
end;
$$;

update public.categories set is_essential = false
where parent_id is not null and name in ('Eating out', 'Ride-hailing') and is_essential is true;
