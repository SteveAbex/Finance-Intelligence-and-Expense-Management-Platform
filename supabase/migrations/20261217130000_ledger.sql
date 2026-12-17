-- Phase 3: the ledger. Transactions, tags, receipts, recurring rules, imports and FX rates.
-- Every transaction has exactly one kind; the kind alone decides whether it is income, spending or neither.

-------------------------------------------------------------------------------
-- FX rates (reference data, filled by a scheduled job or by admins)
-------------------------------------------------------------------------------
create table public.fx_rates (
  rate_date date not null,
  base char(3) not null references public.currencies (code),
  quote char(3) not null references public.currencies (code),
  rate numeric(20, 10) not null check (rate > 0),
  source text not null check (length(source) <= 40),
  primary key (rate_date, base, quote),
  check (base <> quote)
);
alter table public.fx_rates enable row level security;
create policy fx_rates_read on public.fx_rates for select to authenticated using (true);
grant select on public.fx_rates to authenticated;

-------------------------------------------------------------------------------
-- Tags, imports, recurring rules
-------------------------------------------------------------------------------
create table public.tags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 40),
  created_at timestamptz not null default now()
);
create unique index tags_unique_name on public.tags (workspace_id, lower(btrim(name)));

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  file_name text not null check (length(file_name) <= 200),
  row_count int not null check (row_count >= 0),
  imported_count int not null default 0,
  duplicate_count int not null default 0,
  skipped_count int not null default 0,
  column_map jsonb not null default '{}'::jsonb,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.recurring_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  -- Transaction fields copied to each occurrence (validated by the same rules as a manual entry).
  template jsonb not null,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly', 'yearly')),
  interval_count smallint not null default 1 check (interval_count between 1 and 12),
  start_on date not null,
  next_run_on date not null,
  ends_on date,
  auto_post boolean not null default true,
  paused_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on is null or ends_on >= start_on)
);

-------------------------------------------------------------------------------
-- Transactions
-------------------------------------------------------------------------------
create table public.transactions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('income', 'expense', 'refund', 'transfer', 'savings_contribution',
    'investment', 'debt_repayment', 'debt_drawdown', 'adjustment')),
  status text not null default 'posted' check (status in ('posted', 'pending')),
  occurred_on date not null check (occurred_on between date '1990-01-01' and date '2100-12-31'),
  description text not null check (length(btrim(description)) between 1 and 280),
  from_wallet_id uuid references public.wallets (id) on delete restrict,
  to_wallet_id uuid references public.wallets (id) on delete restrict,
  category_id uuid references public.categories (id) on delete restrict,

  -- What the user paid or received, in the currency of the deal.
  original_amount_minor bigint not null check (original_amount_minor > 0 and original_amount_minor <= 1000000000000000),
  original_currency char(3) not null references public.currencies (code),
  -- Effect on each wallet, in that wallet's own currency.
  from_amount_minor bigint check (from_amount_minor > 0),
  to_amount_minor bigint check (to_amount_minor >= 0),
  -- Reporting value in the workspace base currency, fixed at entry time.
  base_amount_minor bigint not null check (base_amount_minor >= 0),
  base_currency char(3) not null references public.currencies (code),
  fx_rate numeric(20, 10) not null default 1 check (fx_rate > 0),
  fx_rate_source text not null default 'same_currency' check (fx_rate_source in ('same_currency', 'daily_table', 'user_override', 'derived')),
  fx_rate_date date,
  -- Debt repayment split (from-wallet currency) and the interest part in base currency.
  principal_minor bigint check (principal_minor >= 0),
  interest_minor bigint check (interest_minor >= 0),
  base_interest_minor bigint check (base_interest_minor >= 0),

  payment_method text check (payment_method in ('cash', 'card', 'bank_transfer', 'ussd', 'pos', 'mobile_money', 'direct_debit', 'cheque', 'other')),
  frequency text not null default 'one_time' check (frequency in ('one_time', 'recurring')),
  is_essential boolean,
  is_fixed boolean,
  is_emergency boolean not null default false,
  notes text check (length(notes) <= 2000),
  recurring_rule_id uuid references public.recurring_rules (id) on delete set null,
  refund_of_id uuid references public.transactions (id) on delete set null,
  import_batch_id uuid references public.import_batches (id) on delete set null,
  dedupe_hash text not null,
  client_mutation_id uuid unique,
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,

  -- Which wallets each kind touches.
  check (
    (kind in ('income', 'refund') and to_wallet_id is not null and from_wallet_id is null)
    or (kind = 'expense' and from_wallet_id is not null and to_wallet_id is null)
    or (kind in ('transfer', 'savings_contribution', 'investment', 'debt_repayment', 'debt_drawdown')
        and from_wallet_id is not null and to_wallet_id is not null and from_wallet_id <> to_wallet_id)
    or (kind = 'adjustment' and num_nonnulls(from_wallet_id, to_wallet_id) = 1)
  ),
  check ((from_wallet_id is null) = (from_amount_minor is null)),
  check ((to_wallet_id is null) = (to_amount_minor is null)),
  check (kind not in ('income', 'expense', 'refund') or category_id is not null),
  check (kind = 'debt_repayment' or (principal_minor is null and interest_minor is null and base_interest_minor is null)),
  check (principal_minor is null or interest_minor is null or principal_minor + interest_minor = from_amount_minor),
  check (refund_of_id is null or kind = 'refund')
);

create index transactions_ws_date on public.transactions (workspace_id, occurred_on desc, created_at desc) where deleted_at is null;
create index transactions_ws_category on public.transactions (workspace_id, category_id, occurred_on) where deleted_at is null;
create index transactions_from_wallet on public.transactions (from_wallet_id) where deleted_at is null;
create index transactions_to_wallet on public.transactions (to_wallet_id) where deleted_at is null;
create index transactions_dedupe on public.transactions (workspace_id, dedupe_hash) where deleted_at is null;
create index transactions_search on public.transactions
  using gin (to_tsvector('simple', description || ' ' || coalesce(notes, ''))) where deleted_at is null;

create table public.transaction_tags (
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  tag_id uuid not null references public.tags (id) on delete cascade,
  primary key (transaction_id, tag_id)
);
create index transaction_tags_tag on public.transaction_tags (tag_id);

create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  transaction_id uuid not null references public.transactions (id) on delete cascade,
  storage_path text not null unique check (length(storage_path) <= 300),
  file_name text not null check (length(file_name) <= 200),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  size_bytes int not null check (size_bytes between 1 and 10485760),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index attachments_txn on public.attachments (transaction_id);

-------------------------------------------------------------------------------
-- Integrity: everything a transaction points at must be in its workspace and fit its kind.
-------------------------------------------------------------------------------
create or replace function private.check_transaction()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  fw_ws uuid; fw_type text; fw_cur char(3);
  tw_ws uuid; tw_type text; tw_cur char(3);
  cat_ws uuid; cat_kind text;
  ws_base char(3);
begin
  select base_currency into ws_base from public.workspaces where id = new.workspace_id;
  if ws_base is null then
    raise exception 'Set your preferred currency before adding transactions' using errcode = '23514';
  end if;
  if new.base_currency <> ws_base then
    raise exception 'Base currency must match the workspace currency' using errcode = '23514';
  end if;

  if new.from_wallet_id is not null then
    select workspace_id, type, currency into fw_ws, fw_type, fw_cur from public.wallets where id = new.from_wallet_id;
    if fw_ws is distinct from new.workspace_id then
      raise exception 'Account not found' using errcode = '23503';
    end if;
  end if;
  if new.to_wallet_id is not null then
    select workspace_id, type, currency into tw_ws, tw_type, tw_cur from public.wallets where id = new.to_wallet_id;
    if tw_ws is distinct from new.workspace_id then
      raise exception 'Account not found' using errcode = '23503';
    end if;
  end if;

  -- Wallet types each kind requires.
  if new.kind = 'savings_contribution' and tw_type <> 'savings' then
    raise exception 'Savings contributions must go to a savings account' using errcode = '23514';
  elsif new.kind = 'investment' and tw_type <> 'investment' then
    raise exception 'Investments must go to an investment account' using errcode = '23514';
  elsif new.kind = 'debt_repayment' and tw_type not in ('loan', 'credit_card') then
    raise exception 'Debt repayments must go to a loan or credit card' using errcode = '23514';
  elsif new.kind = 'debt_drawdown' and fw_type not in ('loan', 'credit_card') then
    raise exception 'A loan drawdown must come from a loan or credit card' using errcode = '23514';
  elsif new.kind = 'income' and tw_type in ('loan', 'credit_card') then
    raise exception 'Income cannot be paid into a loan account' using errcode = '23514';
  end if;

  -- Same currency on both sides means the same amount moves.
  if new.from_wallet_id is not null and new.to_wallet_id is not null and fw_cur = tw_cur
     and new.kind <> 'debt_repayment' and new.from_amount_minor <> new.to_amount_minor then
    raise exception 'Both sides of a same-currency transfer must have the same amount' using errcode = '23514';
  end if;
  if new.kind = 'debt_repayment' and fw_cur = tw_cur
     and new.to_amount_minor <> coalesce(new.principal_minor, new.from_amount_minor) then
    raise exception 'The loan is reduced by the principal part of the repayment' using errcode = '23514';
  end if;

  if new.category_id is not null then
    select workspace_id, applies_to into cat_ws, cat_kind from public.categories where id = new.category_id;
    if cat_ws is distinct from new.workspace_id then
      raise exception 'Category not found' using errcode = '23503';
    end if;
    if (new.kind = 'income' and cat_kind <> 'income')
       or (new.kind in ('expense', 'refund') and cat_kind <> 'expense')
       or (new.kind = 'savings_contribution' and cat_kind <> 'savings')
       or (new.kind = 'investment' and cat_kind <> 'investment')
       or (new.kind in ('debt_repayment', 'debt_drawdown') and cat_kind <> 'debt')
       or (new.kind in ('transfer', 'adjustment')) then
      raise exception 'That category does not fit this type of transaction' using errcode = '23514';
    end if;
  end if;

  if new.refund_of_id is not null and not exists (
    select 1 from public.transactions o where o.id = new.refund_of_id and o.workspace_id = new.workspace_id and o.kind = 'expense'
  ) then
    raise exception 'A refund must point at an expense in the same workspace' using errcode = '23514';
  end if;

  if tg_op = 'UPDATE' then
    if new.workspace_id <> old.workspace_id then
      raise exception 'workspace_id cannot be changed' using errcode = '42501';
    end if;
    new.updated_at := now();
  end if;
  return new;
end;
$$;
create trigger transactions_check before insert or update on public.transactions
  for each row execute function private.check_transaction();

create or replace function private.check_tag_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select workspace_id from public.transactions where id = new.transaction_id)
     is distinct from (select workspace_id from public.tags where id = new.tag_id) then
    raise exception 'Tag not found' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger transaction_tags_check before insert on public.transaction_tags
  for each row execute function private.check_tag_link();

create or replace function private.check_attachment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select workspace_id from public.transactions where id = new.transaction_id) is distinct from new.workspace_id then
    raise exception 'Transaction not found' using errcode = '23503';
  end if;
  if split_part(new.storage_path, '/', 1) <> new.workspace_id::text then
    raise exception 'Invalid storage path' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger attachments_check before insert on public.attachments
  for each row execute function private.check_attachment();

create trigger recurring_touch before update on public.recurring_rules for each row execute function private.touch_updated_at();
create trigger recurring_freeze_ws before update on public.recurring_rules for each row execute function private.freeze_workspace_id();
create trigger tags_freeze_ws before update on public.tags for each row execute function private.freeze_workspace_id();

-- The base currency cannot change once transactions exist (stored base amounts would mix currencies).
create or replace function private.guard_base_currency_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.base_currency is distinct from old.base_currency and exists (
    select 1 from public.transactions t join public.workspaces w on w.id = t.workspace_id
    where w.created_by = new.user_id and w.kind = 'personal' and t.deleted_at is null
  ) then
    raise exception 'Your preferred currency cannot be changed after transactions have been recorded' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger profiles_guard_currency before update of base_currency on public.profiles
  for each row execute function private.guard_base_currency_change();

-- A wallet's currency cannot change once transactions use it.
create or replace function private.guard_wallet_currency_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.currency <> old.currency and exists (
    select 1 from public.transactions t where (t.from_wallet_id = old.id or t.to_wallet_id = old.id) and t.deleted_at is null
  ) then
    raise exception 'An account''s currency cannot change after it has transactions' using errcode = '23514';
  end if;
  if new.type <> old.type and ((old.type in ('loan', 'credit_card')) <> (new.type in ('loan', 'credit_card'))) and exists (
    select 1 from public.transactions t where (t.from_wallet_id = old.id or t.to_wallet_id = old.id) and t.deleted_at is null
  ) then
    raise exception 'An account with transactions cannot switch between an asset and a debt' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger wallets_guard_currency before update of currency, type on public.wallets
  for each row execute function private.guard_wallet_currency_change();

-------------------------------------------------------------------------------
-- Balances: asset wallets hold money (opening + in - out); debt wallets show amount owed (opening + out - in).
-------------------------------------------------------------------------------
create view public.wallet_balances with (security_invoker = true) as
  select
    w.id as wallet_id,
    w.workspace_id,
    w.currency,
    w.type,
    (w.type in ('loan', 'credit_card')) as is_liability,
    (w.opening_balance_minor
      + case when w.type in ('loan', 'credit_card') then coalesce(f.outflow, 0) - coalesce(t.inflow, 0)
             else coalesce(t.inflow, 0) - coalesce(f.outflow, 0) end)::bigint as balance_minor
  from public.wallets w
  left join (
    select from_wallet_id as wid, sum(from_amount_minor) as outflow
    from public.transactions where deleted_at is null and status = 'posted' and from_wallet_id is not null
    group by from_wallet_id
  ) f on f.wid = w.id
  left join (
    select to_wallet_id as wid, sum(to_amount_minor) as inflow
    from public.transactions where deleted_at is null and status = 'posted' and to_wallet_id is not null
    group by to_wallet_id
  ) t on t.wid = w.id;

-------------------------------------------------------------------------------
-- Recurring: create due occurrences for the caller's workspace (also called by the scheduler later).
-------------------------------------------------------------------------------
create or replace function private.next_occurrence(d date, freq text, n int, anchor date)
returns date
language sql
immutable
set search_path = ''
as $$
  select case freq
    when 'daily' then d + n
    when 'weekly' then d + 7 * n
    -- Month steps are counted from the anchor so the 31st stays at month end (31 Jan -> 28 Feb -> 31 Mar).
    when 'monthly' then (anchor + make_interval(months =>
      (extract(year from d)::int * 12 + extract(month from d)::int)
      - (extract(year from anchor)::int * 12 + extract(month from anchor)::int) + n))::date
    when 'yearly' then (anchor + make_interval(years => (extract(year from d)::int - extract(year from anchor)::int) + n))::date
  end;
$$;

create or replace function public.run_due_recurring(as_of date)
returns int
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
  d date;
  created int := 0;
  guard int;
  t jsonb;
begin
  if as_of > current_date + 1 then
    raise exception 'Cannot run future occurrences' using errcode = '22023';
  end if;
  for r in
    select * from public.recurring_rules
    where paused_at is null and next_run_on <= as_of and (ends_on is null or next_run_on <= ends_on)
    for update
  loop
    d := r.next_run_on;
    guard := 0;
    t := r.template;
    while d <= as_of and (r.ends_on is null or d <= r.ends_on) and guard < 400 loop
      insert into public.transactions (
        workspace_id, kind, status, occurred_on, description, from_wallet_id, to_wallet_id, category_id,
        original_amount_minor, original_currency, from_amount_minor, to_amount_minor, base_amount_minor, base_currency,
        fx_rate, fx_rate_source, fx_rate_date, principal_minor, interest_minor, base_interest_minor,
        payment_method, frequency, is_essential, is_fixed, notes, recurring_rule_id, dedupe_hash, created_by)
      values (
        r.workspace_id, t ->> 'kind', case when r.auto_post then 'posted' else 'pending' end, d, t ->> 'description',
        (t ->> 'from_wallet_id')::uuid, (t ->> 'to_wallet_id')::uuid, (t ->> 'category_id')::uuid,
        (t ->> 'original_amount_minor')::bigint, t ->> 'original_currency',
        (t ->> 'from_amount_minor')::bigint, (t ->> 'to_amount_minor')::bigint,
        (t ->> 'base_amount_minor')::bigint, t ->> 'base_currency',
        coalesce((t ->> 'fx_rate')::numeric, 1), coalesce(t ->> 'fx_rate_source', 'same_currency'), (t ->> 'fx_rate_date')::date,
        (t ->> 'principal_minor')::bigint, (t ->> 'interest_minor')::bigint, (t ->> 'base_interest_minor')::bigint,
        t ->> 'payment_method', 'recurring', (t ->> 'is_essential')::boolean, (t ->> 'is_fixed')::boolean, t ->> 'notes',
        r.id, concat_ws('|', 'rec', r.id::text, d::text), r.created_by);
      created := created + 1;
      d := private.next_occurrence(d, r.frequency, r.interval_count, r.start_on);
      guard := guard + 1;
    end loop;
    update public.recurring_rules set next_run_on = d where id = r.id;
  end loop;
  return created;
end;
$$;
revoke all on function public.run_due_recurring(date) from public, anon;
grant execute on function public.run_due_recurring(date) to authenticated, service_role;

-------------------------------------------------------------------------------
-- Grants and RLS
-------------------------------------------------------------------------------
grant select, insert, update, delete on public.transactions, public.tags, public.transaction_tags,
  public.recurring_rules, public.attachments to authenticated;
grant select, insert, update on public.import_batches to authenticated;
grant select on public.wallet_balances to authenticated;
grant all on public.transactions, public.tags, public.transaction_tags, public.recurring_rules, public.attachments,
  public.import_batches, public.fx_rates to service_role;
grant select on public.wallet_balances to service_role;

alter table public.transactions enable row level security;
alter table public.tags enable row level security;
alter table public.transaction_tags enable row level security;
alter table public.recurring_rules enable row level security;
alter table public.attachments enable row level security;
alter table public.import_batches enable row level security;

do $$
declare
  t text;
begin
  foreach t in array array['transactions', 'tags', 'recurring_rules', 'attachments', 'import_batches'] loop
    execute format('create policy %1$s_select on public.%1$s for select to authenticated using ((select private.is_workspace_member(workspace_id)))', t);
    execute format('create policy %1$s_insert on public.%1$s for insert to authenticated with check ((select private.can_write_workspace(workspace_id)))', t);
    execute format('create policy %1$s_update on public.%1$s for update to authenticated using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)))', t);
    execute format('create policy %1$s_delete on public.%1$s for delete to authenticated using ((select private.can_write_workspace(workspace_id)))', t);
    execute format('create policy %1$s_mfa on public.%1$s as restrictive for all to authenticated using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()))', t);
  end loop;
end $$;

create policy transaction_tags_select on public.transaction_tags for select to authenticated
  using (exists (select 1 from public.transactions x where x.id = transaction_id));
create policy transaction_tags_insert on public.transaction_tags for insert to authenticated
  with check (exists (select 1 from public.transactions x where x.id = transaction_id and (select private.can_write_workspace(x.workspace_id))));
create policy transaction_tags_delete on public.transaction_tags for delete to authenticated
  using (exists (select 1 from public.transactions x where x.id = transaction_id and (select private.can_write_workspace(x.workspace_id))));

-------------------------------------------------------------------------------
-- Receipt storage: private bucket, files under <workspace_id>/..., members only.
-------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

create policy receipts_read on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (select private.is_workspace_member(((storage.foldername(name))[1])::uuid)) and (select private.mfa_satisfied()));
create policy receipts_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and (select private.can_write_workspace(((storage.foldername(name))[1])::uuid)) and (select private.mfa_satisfied()));
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (select private.can_write_workspace(((storage.foldername(name))[1])::uuid)) and (select private.mfa_satisfied()));
