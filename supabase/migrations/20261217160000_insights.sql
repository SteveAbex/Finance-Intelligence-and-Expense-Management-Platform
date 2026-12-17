-- Phase 6: the intelligence engine's output. Insights are computed by the deterministic rules engine
-- (src/lib/domain/insights.ts); each row stores the facts it was built from and the wording shown.

create table public.insights (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  code text not null check (code in ('small_frequent_spend', 'category_overspend', 'unusual_transaction',
    'forgotten_subscription', 'recurring_increase', 'lifestyle_inflation', 'impulse_pattern',
    'excess_discretionary', 'budget_exceeded', 'irregular_spend', 'rising_obligations', 'savings_decline')),
  confidence text not null check (confidence in ('confirmed', 'potential', 'needs_confirmation')),
  -- code + subject + period; one row per finding, so a dismissed finding stays dismissed.
  dedupe_key text not null check (length(dedupe_key) between 3 and 200),
  -- What the finding is about (a category, merchant or the whole budget), for "not relevant" suppression.
  subject_key text not null check (length(subject_key) between 1 and 160),
  period_key text not null check (length(period_key) <= 20),
  facts jsonb not null check (jsonb_typeof(facts) = 'object' and pg_column_size(facts) < 16000),
  facts_hash text not null check (length(facts_hash) <= 64),
  narrative jsonb not null check (jsonb_typeof(narrative) = 'object' and pg_column_size(narrative) < 16000),
  narrative_source text not null default 'template' check (narrative_source in ('template', 'ai')),
  -- Estimated monthly money at stake, base-currency minor units. Used for ordering only.
  impact_minor bigint not null default 0 check (impact_minor >= 0),
  status text not null default 'new' check (status in ('new', 'seen', 'dismissed', 'acted', 'confirmed_needed')),
  feedback text check (feedback in ('useful', 'not_useful')),
  status_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, dedupe_key)
);
create index insights_ws_recent on public.insights (workspace_id, created_at desc);
create index insights_ws_subject on public.insights (workspace_id, code, subject_key, status_changed_at desc);

comment on column public.insights.status is
  'new/seen: open. dismissed: hide. acted: the user says they did something about it. confirmed_needed: '
  'the user confirmed a subscription is still wanted (suppresses that subscription for 90 days).';

create trigger insights_touch before update on public.insights for each row execute function private.touch_updated_at();
create trigger insights_freeze_ws before update on public.insights for each row execute function private.freeze_workspace_id();

-- Users may change only the status and feedback of their insights; the server (with the user's session)
-- writes the computed columns. Nobody can delete history except by deleting the workspace.
grant select, insert on public.insights to authenticated;
grant update (status, feedback, status_changed_at, facts, facts_hash, narrative, narrative_source, impact_minor, confidence)
  on public.insights to authenticated;
grant all on public.insights to service_role;

alter table public.insights enable row level security;
create policy insights_select on public.insights for select to authenticated using ((select private.is_workspace_member(workspace_id)));
create policy insights_insert on public.insights for insert to authenticated with check ((select private.can_write_workspace(workspace_id)));
create policy insights_update on public.insights for update to authenticated
  using ((select private.can_write_workspace(workspace_id))) with check ((select private.can_write_workspace(workspace_id)));
create policy insights_mfa on public.insights as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));

-- Unusual-transaction alerts come from the engine as well.
alter table public.alerts drop constraint alerts_kind_check;
alter table public.alerts add constraint alerts_kind_check
  check (kind in ('budget_threshold', 'budget_exceeded', 'goal_achieved', 'goal_behind', 'unusual_transaction'));

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.insights;
  end if;
end $$;
