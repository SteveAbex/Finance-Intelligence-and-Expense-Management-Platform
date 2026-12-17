-- One round trip for the intelligence engine: posted transactions in a date range with their effective
-- essential/fixed flags, as a compact JSON array of arrays (not subject to the API's row limit).
-- [id, occurred_on, kind, base_amount_minor, base_interest_minor, category_id, from_wallet_id, to_wallet_id,
--  description (first 80 characters), is_essential, is_fixed]
create or replace function public.insight_rows(p_workspace uuid, p_from date, p_to date)
returns json
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(json_agg(json_build_array(
           t.id, t.occurred_on, t.kind, t.base_amount_minor, t.base_interest_minor, t.category_id, t.from_wallet_id, t.to_wallet_id,
           left(t.description, 80), coalesce(t.is_essential, c.is_essential), coalesce(t.is_fixed, c.is_fixed))
         order by t.occurred_on, t.id), '[]'::json)
  from public.transactions t
  left join public.categories c on c.id = t.category_id
  where t.workspace_id = p_workspace
    and t.deleted_at is null
    and t.status = 'posted'
    and t.occurred_on between p_from and p_to
    and p_to - p_from <= 400;
$$;
revoke all on function public.insight_rows(uuid, date, date) from public, anon;
grant execute on function public.insight_rows(uuid, date, date) to authenticated, service_role;

-- A cheap fingerprint of everything the engine reads, so the engine re-runs only when something changed
-- (or the day changed). Uses existing indexes; no transaction rows are read.
create or replace function public.insight_fingerprint(p_workspace uuid, p_today date)
returns text
language sql
stable
security invoker
set search_path = ''
as $$
  select md5(concat_ws('|', p_today,
    (select concat(count(*), ':', max(updated_at)) from public.transactions where workspace_id = p_workspace),
    (select concat(count(*), ':', max(updated_at)) from public.budgets where workspace_id = p_workspace),
    (select concat(count(*), ':', max(updated_at)) from public.categories where workspace_id = p_workspace),
    (select concat(count(*), ':', max(updated_at)) from public.wallets where workspace_id = p_workspace),
    (select concat(count(*), ':', max(status_changed_at)) from public.insights where workspace_id = p_workspace and status = 'confirmed_needed'),
    (select max(p.updated_at) from public.profiles p join public.workspaces w on w.created_by = p.user_id where w.id = p_workspace),
    (select max(recorded_at) from public.consents c join public.workspaces w on w.created_by = c.user_id where w.id = p_workspace and c.purpose = 'ai_insights')
  ));
$$;
revoke all on function public.insight_fingerprint(uuid, date) from public, anon;
grant execute on function public.insight_fingerprint(uuid, date) to authenticated, service_role;

-- The last engine run per workspace: its fingerprint and the findings that were current.
create table public.insight_runs (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  fingerprint text not null check (length(fingerprint) <= 64),
  dedupe_keys text[] not null default '{}' check (coalesce(array_length(dedupe_keys, 1), 0) <= 500),
  ran_at timestamptz not null default now()
);
grant select, insert, update on public.insight_runs to authenticated;
grant all on public.insight_runs to service_role;
alter table public.insight_runs enable row level security;
create policy insight_runs_select on public.insight_runs for select to authenticated using ((select private.is_workspace_member(workspace_id)));
create policy insight_runs_insert on public.insight_runs for insert to authenticated with check ((select private.can_write_workspace(workspace_id)));
create policy insight_runs_update on public.insight_runs for update to authenticated
  using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)));
create policy insight_runs_mfa on public.insight_runs as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
