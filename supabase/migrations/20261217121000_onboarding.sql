-- Atomic onboarding: profile, wallets, debts, category choices, goals, notification and consent choices.
-- SECURITY INVOKER: every statement runs under the caller's RLS policies.
create or replace function public.complete_onboarding(payload jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  ws uuid;
  w jsonb;
  g jsonb;
  c text;
  p jsonb := payload -> 'profile';
begin
  if uid is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  select id into ws from public.workspaces where created_by = uid and kind = 'personal';
  if ws is null then
    raise exception 'Workspace not found' using errcode = 'P0002';
  end if;
  if (select onboarded_at from public.profiles where user_id = uid) is not null then
    raise exception 'Onboarding already completed' using errcode = '55000';
  end if;
  if jsonb_array_length(coalesce(payload -> 'wallets', '[]')) not between 1 and 20 then
    raise exception 'Add between 1 and 20 accounts' using errcode = '22023';
  end if;

  update public.profiles set
    full_name = p ->> 'full_name',
    country_code = p ->> 'country_code',
    base_currency = p ->> 'base_currency',
    time_zone = p ->> 'time_zone',
    fy_start_month = (p ->> 'fy_start_month')::smallint,
    income_frequency = p ->> 'income_frequency',
    income_sources = coalesce((select array_agg(x) from jsonb_array_elements_text(p -> 'income_sources') x), '{}'),
    employment_status = p ->> 'employment_status',
    budget_method = p ->> 'budget_method',
    monthly_budget_minor = (p ->> 'monthly_budget_minor')::bigint,
    savings_target_pct = (p ->> 'savings_target_pct')::numeric,
    report_frequency = p ->> 'report_frequency',
    onboarded_at = now()
  where user_id = uid;

  for w in select * from jsonb_array_elements(payload -> 'wallets') loop
    insert into public.wallets (workspace_id, name, type, currency, opening_balance_minor, opening_date,
                                monthly_repayment_minor, interest_rate_pct)
    values (ws, w ->> 'name', w ->> 'type', w ->> 'currency', (w ->> 'opening_balance_minor')::bigint,
            coalesce((w ->> 'opening_date')::date, current_date),
            (w ->> 'monthly_repayment_minor')::bigint, (w ->> 'interest_rate_pct')::numeric);
  end loop;

  -- Starter categories the user unticked are archived (kept, so they can be restored).
  update public.categories set archived_at = now()
  where workspace_id = ws and parent_id is null
    and id in (select (x)::uuid from jsonb_array_elements_text(coalesce(payload -> 'archive_category_ids', '[]')) x);
  update public.categories ch set archived_at = now()
  from public.categories par
  where ch.parent_id = par.id and par.workspace_id = ws and par.archived_at is not null and ch.archived_at is null;

  for c in select * from jsonb_array_elements_text(coalesce(payload -> 'custom_categories', '[]')) loop
    insert into public.categories (workspace_id, name, applies_to, sort_order)
    values (ws, c, 'expense', 250)
    on conflict do nothing;
  end loop;

  for g in select * from jsonb_array_elements(coalesce(payload -> 'goals', '[]')) loop
    insert into public.goals (workspace_id, name, type, target_minor, currency, target_date, contribution_frequency)
    values (ws, g ->> 'name', g ->> 'type', (g ->> 'target_minor')::bigint, p ->> 'base_currency',
            (g ->> 'target_date')::date, coalesce(g ->> 'contribution_frequency', 'monthly'));
  end loop;

  update public.notification_preferences np set
    enabled = (n ->> 'enabled')::boolean,
    channels = coalesce((select array_agg(x) from jsonb_array_elements_text(n -> 'channels') x), '{}'),
    updated_at = now()
  from jsonb_array_elements(coalesce(payload -> 'notifications', '[]')) n
  where np.user_id = uid and np.type = n ->> 'type';

  insert into public.consents (user_id, purpose, version, granted)
  select uid, k.key, payload ->> 'consent_version', (k.value)::boolean
  from jsonb_each_text(coalesce(payload -> 'consents', '{}')) k
  where k.key in ('ai_insights', 'aggregate_analytics', 'marketing_email');

  perform public.log_user_event('onboarding.completed', '{}'::jsonb);
end;
$$;

revoke all on function public.complete_onboarding(jsonb) from public, anon;
grant execute on function public.complete_onboarding(jsonb) to authenticated;
