-- Phase 8: administrator dashboard, aggregated analytics and the consent-based advisory workflow.
--
-- Principles
-- * Staff roles live in public.staff_roles (no client access). Every staff function checks the role AND
--   a two-step-verified (aal2) session, and writes to the append-only audit log.
-- * platform_admin sees platform figures and anonymised aggregates only. Aggregates include only users
--   who consented to 'aggregate_analytics', and every statistic is computed over at least 20 users;
--   smaller groups are suppressed inside the database, so the app cannot bypass the rule.
-- * support_advisor sees an individual's figures only through an active, time-limited grant that the
--   user created, and each view is audited and visible to that user.
-- * super_admin can do both, manage staff roles and read the audit log.

-------------------------------------------------------------------------------
-- Staff helpers
-------------------------------------------------------------------------------
create or replace function private.staff_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.role from public.staff_roles r
  where r.user_id = (select auth.uid()) and coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2';
$$;

create or replace function private.require_staff(allowed text[])
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v text := private.staff_role();
begin
  if v is null or not (v = any (allowed)) then
    raise exception 'Not permitted' using errcode = '42501';
  end if;
  return v;
end;
$$;

create or replace function private.staff_audit(v_role text, v_action text, v_target uuid, v_target_type text, v_target_id uuid, v_details jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_log (actor_id, actor_role, action, target_user_id, target_type, target_id, details)
  values ((select auth.uid()), v_role, v_action, v_target, v_target_type, v_target_id, coalesce(v_details, '{}'::jsonb));
$$;

revoke all on function private.staff_role() from public, anon, authenticated;
revoke all on function private.require_staff(text[]) from public, anon, authenticated;
revoke all on function private.staff_audit(text, text, uuid, text, uuid, jsonb) from public, anon, authenticated;

-- The caller's own staff role (null for ordinary users) and whether the session is two-step verified.
create or replace function public.my_staff_role()
returns table (role text, mfa_ok boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select r.role, coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
  from public.staff_roles r where r.user_id = (select auth.uid());
$$;
revoke all on function public.my_staff_role() from public, anon;
grant execute on function public.my_staff_role() to authenticated;

-------------------------------------------------------------------------------
-- Product activity (which areas people use, by day) and server errors
-------------------------------------------------------------------------------
create table public.user_activity (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  area text not null check (area in ('home', 'transactions', 'budgets', 'goals', 'insights', 'reports', 'settings')),
  primary key (user_id, day, area)
);
create index user_activity_day on public.user_activity (day, user_id);
alter table public.user_activity enable row level security;
grant all on public.user_activity to service_role;

create or replace function public.record_activity(p_area text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Not signed in' using errcode = '42501';
  end if;
  insert into public.user_activity (user_id, day, area)
  values ((select auth.uid()), (now() at time zone 'utc')::date, p_area)
  on conflict do nothing;
end;
$$;
revoke all on function public.record_activity(text) from public, anon;
grant execute on function public.record_activity(text) to authenticated;

-- No user data: route pattern without query string, error class and Next.js digest only.
create table public.app_errors (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  source text not null check (source in ('server', 'cron', 'notification')),
  route text check (length(route) <= 200),
  error_name text check (length(error_name) <= 100),
  digest text check (length(digest) <= 100)
);
create index app_errors_time on public.app_errors (occurred_at desc);
alter table public.app_errors enable row level security;
grant all on public.app_errors to service_role;

-------------------------------------------------------------------------------
-- Advisory access: created and revoked only by the user, for at most 30 days
-------------------------------------------------------------------------------
create table public.advisory_grants (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  purpose text not null check (purpose in ('budgeting', 'savings', 'debt', 'general_review')),
  scope text not null check (scope in ('report', 'report_and_transactions')),
  message text check (length(message) <= 500),
  granted_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  check (expires_at > granted_at and expires_at <= granted_at + interval '30 days 1 minute')
);
create index advisory_grants_user on public.advisory_grants (user_id, granted_at desc);
create index advisory_grants_active on public.advisory_grants (expires_at) where revoked_at is null;
alter table public.advisory_grants enable row level security;
grant select on public.advisory_grants to authenticated;
grant all on public.advisory_grants to service_role;
create policy advisory_grants_own_select on public.advisory_grants for select to authenticated
  using (user_id = (select auth.uid()));

create table public.advisory_notes (
  id uuid primary key default gen_random_uuid(),
  grant_id uuid not null references public.advisory_grants (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  author_id uuid references auth.users (id) on delete set null,
  body text not null check (length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index advisory_notes_user on public.advisory_notes (user_id, created_at desc);
alter table public.advisory_notes enable row level security;
grant select on public.advisory_notes to authenticated;
grant all on public.advisory_notes to service_role;
create policy advisory_notes_own_select on public.advisory_notes for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.grant_advisory_access(p_purpose text, p_scope text, p_days int, p_message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  ws uuid;
  gid uuid;
begin
  if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  if not private.mfa_satisfied() then raise exception 'Verification required' using errcode = '42501'; end if;
  if p_days is null or p_days < 1 or p_days > 30 then raise exception 'Choose between 1 and 30 days' using errcode = '22023'; end if;
  select id into ws from public.workspaces where created_by = uid and kind = 'personal';
  if ws is null then raise exception 'No workspace' using errcode = '22023'; end if;
  -- One active grant at a time: a new one replaces the old.
  update public.advisory_grants set revoked_at = now() where user_id = uid and revoked_at is null and expires_at > now();
  insert into public.advisory_grants (user_id, workspace_id, purpose, scope, message, expires_at)
  values (uid, ws, p_purpose, p_scope, nullif(btrim(p_message), ''), now() + make_interval(days => p_days))
  returning id into gid;
  insert into public.audit_log (actor_id, actor_role, action, target_user_id, target_type, target_id, details)
  values (uid, 'user', 'advisory.granted', uid, 'advisory_grant', gid, jsonb_build_object('purpose', p_purpose, 'scope', p_scope, 'days', p_days));
  return gid;
end;
$$;
revoke all on function public.grant_advisory_access(text, text, int, text) from public, anon;
grant execute on function public.grant_advisory_access(text, text, int, text) to authenticated;

create or replace function public.revoke_advisory_access(p_grant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Not signed in' using errcode = '42501'; end if;
  update public.advisory_grants set revoked_at = now() where id = p_grant and user_id = uid and revoked_at is null;
  if not found then raise exception 'Not found' using errcode = 'P0002'; end if;
  insert into public.audit_log (actor_id, actor_role, action, target_user_id, target_type, target_id)
  values (uid, 'user', 'advisory.revoked', uid, 'advisory_grant', p_grant);
end;
$$;
revoke all on function public.revoke_advisory_access(uuid) from public, anon;
grant execute on function public.revoke_advisory_access(uuid) to authenticated;

create or replace function private.active_grant(p_grant uuid)
returns public.advisory_grants
language sql
stable
security definer
set search_path = ''
as $$
  select g.* from public.advisory_grants g where g.id = p_grant and g.revoked_at is null and g.expires_at > now();
$$;
revoke all on function private.active_grant(uuid) from public, anon, authenticated;

-- Advisors see only active grants: who, why, what scope and until when. Nothing financial.
create or replace function public.advisor_list_grants()
returns table (id uuid, full_name text, purpose text, scope text, message text, granted_at timestamptz, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['support_advisor', 'super_admin']);
begin
  perform private.staff_audit(v_role, 'advisory.list_viewed', null, null, null, null);
  return query
    select g.id, p.full_name, g.purpose, g.scope, g.message, g.granted_at, g.expires_at
    from public.advisory_grants g join public.profiles p on p.user_id = g.user_id
    where g.revoked_at is null and g.expires_at > now() and g.user_id <> (select auth.uid())
    order by g.granted_at;
end;
$$;
revoke all on function public.advisor_list_grants() from public, anon;
grant execute on function public.advisor_list_grants() to authenticated;

-- Opening a review: checks the grant, records the access (visible to the user) and returns what the
-- server needs to build the report. The server builds it only after this call succeeds.
create or replace function public.advisor_open_grant(p_grant uuid)
returns table (user_id uuid, workspace_id uuid, scope text, purpose text, full_name text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['support_advisor', 'super_admin']);
  g public.advisory_grants;
begin
  g := private.active_grant(p_grant);
  if g.id is null or g.user_id = (select auth.uid()) then
    raise exception 'No active permission' using errcode = '42501';
  end if;
  perform private.staff_audit(v_role, 'advisory.report_viewed', g.user_id, 'advisory_grant', g.id, jsonb_build_object('scope', g.scope));
  return query select g.user_id, g.workspace_id, g.scope, g.purpose, p.full_name, g.expires_at
    from public.profiles p where p.user_id = g.user_id;
end;
$$;
revoke all on function public.advisor_open_grant(uuid) from public, anon;
grant execute on function public.advisor_open_grant(uuid) to authenticated;

create or replace function public.advisor_transactions(p_grant uuid, p_from date, p_to date)
returns table (occurred_on date, kind text, description text, category text, amount_minor bigint, currency char(3))
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['support_advisor', 'super_admin']);
  g public.advisory_grants;
begin
  g := private.active_grant(p_grant);
  if g.id is null or g.scope <> 'report_and_transactions' or g.user_id = (select auth.uid()) then
    raise exception 'No permission for transactions' using errcode = '42501';
  end if;
  if p_to < p_from or p_to - p_from > 186 then raise exception 'Invalid period' using errcode = '22023'; end if;
  perform private.staff_audit(v_role, 'advisory.transactions_viewed', g.user_id, 'advisory_grant', g.id,
    jsonb_build_object('from', p_from, 'to', p_to));
  return query
    select t.occurred_on, t.kind, t.description, c.name, t.base_amount_minor, t.base_currency
    from public.transactions t left join public.categories c on c.id = t.category_id
    where t.workspace_id = g.workspace_id and t.deleted_at is null and t.status = 'posted'
      and t.occurred_on between p_from and p_to
    order by t.occurred_on desc, t.created_at desc
    limit 500;
end;
$$;
revoke all on function public.advisor_transactions(uuid, date, date) from public, anon;
grant execute on function public.advisor_transactions(uuid, date, date) to authenticated;

create or replace function public.advisor_add_note(p_grant uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['support_advisor', 'super_admin']);
  g public.advisory_grants;
  nid uuid;
begin
  g := private.active_grant(p_grant);
  if g.id is null or g.user_id = (select auth.uid()) then
    raise exception 'No active permission' using errcode = '42501';
  end if;
  insert into public.advisory_notes (grant_id, user_id, author_id, body) values (g.id, g.user_id, (select auth.uid()), btrim(p_body))
  returning id into nid;
  perform private.staff_audit(v_role, 'advisory.note_added', g.user_id, 'advisory_note', nid, null);
  return nid;
end;
$$;
revoke all on function public.advisor_add_note(uuid, text) from public, anon;
grant execute on function public.advisor_add_note(uuid, text) to authenticated;

-------------------------------------------------------------------------------
-- Platform analytics (no financial values)
-------------------------------------------------------------------------------
create or replace function public.admin_platform_overview(p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['platform_admin', 'super_admin']);
  r jsonb;
  active_in_period int;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 731 then
    raise exception 'Invalid period' using errcode = '22023';
  end if;
  perform private.staff_audit(v_role, 'admin.overview_viewed', null, null, null, jsonb_build_object('from', p_from, 'to', p_to));
  select count(distinct user_id) into active_in_period from public.user_activity where day between p_from and p_to;

  select jsonb_build_object(
    'total_users', (select count(*) from auth.users),
    'onboarded_users', (select count(*) from public.profiles where onboarded_at is not null),
    'new_users', (select count(*) from auth.users where (created_at at time zone 'utc')::date between p_from and p_to),
    'dau', (select count(distinct user_id) from public.user_activity where day = p_to),
    'wau', (select count(distinct user_id) from public.user_activity where day between p_to - 6 and p_to),
    'mau', (select count(distinct user_id) from public.user_activity where day between p_to - 29 and p_to),
    'active_in_period', active_in_period,
    'daily', (
      select coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'active', coalesce(a.n, 0), 'new_users', coalesce(n.n, 0)) order by d.day), '[]'::jsonb)
      from (select generate_series(p_from, p_to, interval '1 day')::date as day) d
      left join (select day, count(distinct user_id) n from public.user_activity where day between p_from and p_to group by day) a on a.day = d.day
      left join (select (created_at at time zone 'utc')::date as day, count(*) n from auth.users group by 1) n on n.day = d.day
    ),
    -- Monthly sign-up cohorts (last 6 months to p_to): share active in each following month.
    'retention', (
      select coalesce(jsonb_agg(x order by x ->> 'cohort'), '[]'::jsonb) from (
        select jsonb_build_object(
          'cohort', c.m,
          'size', count(*),
          'month1', case when c.m + interval '1 month' <= date_trunc('month', p_to) then round(100.0 * count(*) filter (where exists (
            select 1 from public.user_activity a where a.user_id = c.id and date_trunc('month', a.day) = c.m + interval '1 month')) / count(*)) end,
          'month2', case when c.m + interval '2 month' <= date_trunc('month', p_to) then round(100.0 * count(*) filter (where exists (
            select 1 from public.user_activity a where a.user_id = c.id and date_trunc('month', a.day) = c.m + interval '2 month')) / count(*)) end,
          'month3', case when c.m + interval '3 month' <= date_trunc('month', p_to) then round(100.0 * count(*) filter (where exists (
            select 1 from public.user_activity a where a.user_id = c.id and date_trunc('month', a.day) = c.m + interval '3 month')) / count(*)) end
        ) x
        from (select u.id, date_trunc('month', u.created_at at time zone 'utc')::date m from auth.users u) c
        where c.m between (date_trunc('month', p_to) - interval '5 month')::date and p_to
        group by c.m
      ) s
    ),
    'engagement', jsonb_build_object(
      'avg_active_days_30d', (select round(avg(n), 1) from (select count(distinct day) n from public.user_activity where day between p_to - 29 and p_to group by user_id) s),
      'transactions_created', (select count(*) from public.transactions where (created_at at time zone 'utc')::date between p_from and p_to),
      'users_adding_transactions', (select count(distinct created_by) from public.transactions where (created_at at time zone 'utc')::date between p_from and p_to)
    ),
    'notifications', (
      select coalesce(jsonb_agg(jsonb_build_object('channel', channel, 'status', status, 'count', n) order by channel, status), '[]'::jsonb)
      from (select channel, status, count(*) n from public.notifications where (created_at at time zone 'utc')::date between p_from and p_to group by 1, 2) s
    ),
    'notifications_by_type', (
      select coalesce(jsonb_agg(jsonb_build_object('type', type, 'sent', sent, 'failed', failed, 'skipped', skipped) order by type), '[]'::jsonb)
      from (select type, count(*) filter (where status = 'sent') sent, count(*) filter (where status = 'failed') failed,
                   count(*) filter (where status = 'skipped') skipped
            from public.notifications where (created_at at time zone 'utc')::date between p_from and p_to group by 1) s
    ),
    'errors', jsonb_build_object(
      'total', (select count(*) from public.app_errors where (occurred_at at time zone 'utc')::date between p_from and p_to),
      'by_source', (select coalesce(jsonb_object_agg(source, n), '{}'::jsonb) from (
        select source, count(*) n from public.app_errors where (occurred_at at time zone 'utc')::date between p_from and p_to group by 1) s),
      'recent', (select coalesce(jsonb_agg(jsonb_build_object('at', occurred_at, 'source', source, 'route', route, 'name', error_name, 'digest', digest) order by occurred_at desc), '[]'::jsonb)
        from (select * from public.app_errors where (occurred_at at time zone 'utc')::date between p_from and p_to order by occurred_at desc limit 20) s)
    ),
    'features', jsonb_build_object(
      'areas', (select coalesce(jsonb_object_agg(area, n), '{}'::jsonb) from (
        select area, count(distinct user_id) n from public.user_activity where day between p_from and p_to group by 1) s),
      'budgets', (select count(distinct w.created_by) from public.budgets b join public.workspaces w on w.id = b.workspace_id),
      'goals', (select count(distinct w.created_by) from public.goals g join public.workspaces w on w.id = g.workspace_id),
      'recurring', (select count(distinct w.created_by) from public.recurring_rules r join public.workspaces w on w.id = r.workspace_id where r.paused_at is null),
      'imports', (select count(distinct w.created_by) from public.import_batches i join public.workspaces w on w.id = i.workspace_id
                  where (i.created_at at time zone 'utc')::date between p_from and p_to),
      'receipts', (select count(distinct w.created_by) from public.attachments a join public.workspaces w on w.id = a.workspace_id
                   where (a.created_at at time zone 'utc')::date between p_from and p_to),
      'push_devices', (select count(distinct user_id) from public.push_subscriptions),
      'ai_insights_consent', (select count(*) from public.current_consents where purpose = 'ai_insights' and granted),
      'analytics_consent', (select count(*) from public.current_consents where purpose = 'aggregate_analytics' and granted)
    ),
    -- Counts only. The people themselves are invited in the app and decide whether to share anything.
    'support', jsonb_build_object(
      'may_benefit', (select count(*) from (
        select i.workspace_id from public.insights i
        where i.status in ('new', 'seen', 'confirmed_needed') and i.created_at > now() - interval '90 days'
          and i.code in ('savings_decline', 'rising_obligations', 'excess_discretionary', 'category_overspend', 'budget_exceeded', 'lifestyle_inflation')
        group by 1 having count(distinct i.code) >= 2) s),
      'active_grants', (select count(*) from public.advisory_grants where revoked_at is null and expires_at > now())
    ),
    'subscriptions', null
  ) into r;
  return r;
end;
$$;
revoke all on function public.admin_platform_overview(date, date) from public, anon;
grant execute on function public.admin_platform_overview(date, date) to authenticated;

-------------------------------------------------------------------------------
-- Aggregated, anonymised financial behaviour (consenting users, groups of 20 or more)
-------------------------------------------------------------------------------
create or replace function public.admin_behaviour(p_from date, p_to date, p_country text default null,
  p_currency text default null, p_segment text default null, p_wallet_type text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  k constant int := 20;
  v_role text := private.require_staff(array['platform_admin', 'super_admin']);
  v_users uuid[];
  v_ws uuid[];
  n int;
  seg_field text := split_part(coalesce(p_segment, ''), ':', 1);
  seg_value text := split_part(coalesce(p_segment, ''), ':', 2);
  filters jsonb := jsonb_build_object('from', p_from, 'to', p_to, 'country', p_country, 'currency', p_currency, 'segment', p_segment, 'wallet_type', p_wallet_type);
  r jsonb;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 731 then
    raise exception 'Invalid period' using errcode = '22023';
  end if;
  if p_segment is not null and seg_field not in ('employment', 'income') then
    raise exception 'Invalid segment' using errcode = '22023';
  end if;
  perform private.staff_audit(v_role, 'admin.behaviour_viewed', null, null, null, filters);

  select coalesce(array_agg(p.user_id), '{}'), coalesce(array_agg(w.id), '{}') into v_users, v_ws
  from public.profiles p
  join public.workspaces w on w.created_by = p.user_id and w.kind = 'personal'
  where p.onboarded_at is not null
    and exists (select 1 from public.current_consents c where c.user_id = p.user_id and c.purpose = 'aggregate_analytics' and c.granted)
    and (p_country is null or p.country_code = p_country)
    and (p_currency is null or p.base_currency = p_currency)
    and (p_segment is null or (seg_field = 'employment' and p.employment_status = seg_value) or (seg_field = 'income' and p.income_frequency = seg_value))
    and (p_wallet_type is null or exists (select 1 from public.wallets x where x.workspace_id = w.id and x.type = p_wallet_type and x.archived_at is null));
  n := cardinality(v_users);
  if n < k then
    return jsonb_build_object('suppressed', true, 'min_group', k, 'filters', filters);
  end if;

  with tx as (
    select w.created_by uid, date_trunc('month', t.occurred_on)::date m, t.kind, t.base_amount_minor amt,
           coalesce(t.base_interest_minor, 0) intr, t.category_id, fw.type ft, tw.type tt
    from public.transactions t
    join public.workspaces w on w.id = t.workspace_id
    left join public.wallets fw on fw.id = t.from_wallet_id
    left join public.wallets tw on tw.id = t.to_wallet_id
    where t.workspace_id = any (v_ws) and t.deleted_at is null and t.status = 'posted' and t.occurred_on between p_from and p_to
  ),
  -- Same definitions as the app's metrics: expenses net of refunds plus interest; savings = money into
  -- savings and investments minus money taken back out. Transfers are neither income nor expense.
  um as (
    select uid, m,
      coalesce(sum(amt) filter (where kind = 'income'), 0) income,
      coalesce(sum(case when kind = 'expense' then amt when kind = 'refund' then -amt when kind = 'debt_repayment' then intr else 0 end), 0) expenses,
      coalesce(sum(case when kind in ('savings_contribution', 'investment') then amt
                        when kind = 'transfer' and ft in ('savings', 'investment') and coalesce(tt, '') not in ('savings', 'investment') then -amt
                        when kind = 'transfer' and tt = 'savings' and coalesce(ft, '') not in ('savings', 'investment') then amt
                        else 0 end), 0) saved
    from tx group by 1, 2
  ),
  months as (
    select um.m,
      count(*) filter (where income > 0) earners,
      percentile_cont(0.5) within group (order by saved::numeric / nullif(income, 0)) filter (where income > 0) median_savings_rate,
      avg((expenses > income)::int) filter (where income > 0) share_overspending,
      percentile_cont(0.5) within group (order by expenses) filter (where expenses > 0) median_expenses,
      count(*) filter (where expenses > 0) spenders
    from um group by 1
  ),
  -- Spending per user per top-level category (refunds net off).
  cat as (
    select t.uid, lower(btrim(coalesce(pc.name, c.name))) key, max(coalesce(pc.name, c.name)) label,
           sum(case when t.kind = 'expense' then t.amt else -t.amt end) spend
    from tx t
    join public.categories c on c.id = t.category_id
    left join public.categories pc on pc.id = c.parent_id
    where t.kind in ('expense', 'refund')
    group by 1, 2
  ),
  user_spend as (select uid, sum(spend) total from cat where spend > 0 group by 1 having sum(spend) > 0),
  cat_stats as (
    select c.key, max(c.label) label, count(*) users, avg(c.spend::numeric / us.total) avg_share_of_spenders
    from cat c join user_spend us on us.uid = c.uid where c.spend > 0 group by 1
  ),
  period_user as (
    select u.uid, sum(u.income) income, sum(u.saved) saved, sum(u.expenses) expenses,
           p.savings_target_pct target, p.income_frequency freq
    from um u join public.profiles p on p.user_id = u.uid group by u.uid, p.savings_target_pct, p.income_frequency
  ),
  -- Budgets (current amounts) against each month's spending in the period.
  bud as (
    select w.created_by uid, b.category_id, coalesce(lower(btrim(c.name)), '__overall__') key, coalesce(c.name, 'Overall budget') label, b.amount_minor
    from public.budgets b join public.workspaces w on w.id = b.workspace_id
    left join public.categories c on c.id = b.category_id
    where b.workspace_id = any (v_ws)
  ),
  -- Spending per user, month and category, counted against the category and against its parent.
  cm as (
    select t.uid, t.m, x.cid, sum(case when t.kind = 'expense' then t.amt else -t.amt end) spend
    from tx t
    join public.categories c on c.id = t.category_id
    cross join lateral (values (c.id), (c.parent_id)) x (cid)
    where t.kind in ('expense', 'refund') and x.cid is not null
    group by 1, 2, 3
  ),
  bud_month as (
    select b.uid, b.key, b.label, um.m, b.amount_minor budget,
           case when b.category_id is null then um.expenses else coalesce(cm.spend, 0) end spent
    from bud b
    join um on um.uid = b.uid
    left join cm on cm.uid = b.uid and cm.m = um.m and cm.cid = b.category_id
  ),
  bud_stats as (
    select key, max(label) label, count(distinct uid) users,
           count(distinct uid) filter (where spent > budget) users_exceeding,
           avg((spent > budget)::int) month_exceed_rate
    from bud_month group by key
  ),
  rec as (
    select w.created_by uid, lower(btrim(coalesce(pc.name, c.name, 'uncategorised'))) key, max(coalesce(pc.name, c.name, 'Uncategorised')) label
    from public.recurring_rules r
    join public.workspaces w on w.id = r.workspace_id
    left join public.categories c on c.id = (r.template ->> 'category_id')::uuid
    left join public.categories pc on pc.id = c.parent_id
    where r.workspace_id = any (v_ws) and r.paused_at is null and (r.ends_on is null or r.ends_on >= p_to)
      and r.template ->> 'kind' = 'expense'
    group by 1, 2
  ),
  ins as (
    select i.code, count(distinct i.workspace_id) users from public.insights i
    where i.workspace_id = any (v_ws) and (i.created_at at time zone 'utc')::date between p_from and p_to
    group by 1
  ),
  gl as (
    select g.type, w.created_by uid, g.status, g.target_date from public.goals g join public.workspaces w on w.id = g.workspace_id
    where g.workspace_id = any (v_ws) and (g.created_at at time zone 'utc')::date <= p_to
  )
  select jsonb_build_object(
    'suppressed', false,
    'min_group', k,
    'filters', filters,
    'cohort', n,
    'amounts_currency', p_currency,
    'months', (select coalesce(jsonb_agg(jsonb_build_object(
        'month', m,
        'earners', case when earners >= k then earners end,
        'median_savings_rate', case when earners >= k then round(median_savings_rate::numeric, 4) end,
        'share_overspending', case when earners >= k then round(share_overspending::numeric, 4) end,
        'median_expenses_minor', case when p_currency is not null and spenders >= k then round(median_expenses::numeric) end
      ) order by m), '[]'::jsonb) from months),
    'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', label, 'users', users,
        'share_of_users', round(users::numeric / greatest((select count(*) from user_spend), 1), 4),
        'avg_share_of_spend', round(avg_share_of_spenders, 4)) order by users desc, avg_share_of_spenders desc), '[]'::jsonb)
      from cat_stats where users >= k),
    'categories_hidden', (select count(*) from cat_stats where users < k),
    'spenders', (select count(*) from user_spend),
    'budgets', (select coalesce(jsonb_agg(jsonb_build_object('category', label, 'users', users, 'users_exceeding', users_exceeding,
        'share_exceeding', round(users_exceeding::numeric / users, 4), 'month_exceed_rate', round(month_exceed_rate::numeric, 4))
        order by users_exceeding::numeric / users desc), '[]'::jsonb)
      from bud_stats where users >= k),
    'budget_users', (select count(distinct uid) from bud),
    'savings', (select jsonb_build_object(
        'users', count(*) filter (where income > 0),
        'median_rate', case when count(*) filter (where income > 0) >= k then round((percentile_cont(0.5) within group (order by saved::numeric / nullif(income, 0)) filter (where income > 0))::numeric, 4) end,
        'target_users', count(*) filter (where income > 0 and target is not null),
        'share_below_target', case when count(*) filter (where income > 0 and target is not null) >= k
          then round(avg((saved::numeric / income < target / 100.0)::int) filter (where income > 0 and target is not null), 4) end,
        'by_income_frequency', (select coalesce(jsonb_agg(jsonb_build_object('frequency', freq, 'users', c, 'median_rate', round(mr::numeric, 4)) order by freq), '[]'::jsonb)
          from (select freq, count(*) c, percentile_cont(0.5) within group (order by saved::numeric / income) mr
                from period_user where income > 0 group by freq having count(*) >= k) f)
      ) from period_user),
    'recurring', jsonb_build_object(
      'share_with_recurring', round((select count(distinct uid) from rec)::numeric / n, 4),
      'categories', (select coalesce(jsonb_agg(jsonb_build_object('category', label, 'users', users, 'share_of_users', round(users::numeric / n, 4)) order by users desc), '[]'::jsonb)
        from (select key, max(label) label, count(distinct uid) users from rec group by key having count(distinct uid) >= k) s)
    ),
    'leakages', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'users', users, 'share_of_users', round(users::numeric / n, 4)) order by users desc), '[]'::jsonb) from ins),
    'goals', jsonb_build_object(
      'users', (select count(distinct uid) from gl),
      'overall', case when (select count(distinct uid) from gl) >= k then (select jsonb_build_object(
          'goals', count(*), 'achieved', count(*) filter (where status = 'achieved'),
          'completion_rate', round(avg((status = 'achieved')::int), 4),
          'due_goals', count(*) filter (where target_date <= p_to),
          'due_completion_rate', round(avg((status = 'achieved')::int) filter (where target_date <= p_to), 4)) from gl) end,
      'by_type', (select coalesce(jsonb_agg(jsonb_build_object('type', type, 'users', users, 'goals', goals, 'completion_rate', rate) order by users desc), '[]'::jsonb)
        from (select type, count(distinct uid) users, count(*) goals, round(avg((status = 'achieved')::int), 4) rate
              from gl group by type having count(distinct uid) >= k) s)
    )
  ) into r;
  return r;
end;
$$;
revoke all on function public.admin_behaviour(date, date, text, text, text, text) from public, anon;
grant execute on function public.admin_behaviour(date, date, text, text, text, text) to authenticated;

-------------------------------------------------------------------------------
-- Staff management and the audit log (super_admin)
-------------------------------------------------------------------------------
create or replace function public.admin_list_staff()
returns table (user_id uuid, email text, full_name text, role text, granted_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['super_admin']);
begin
  return query select s.user_id, u.email::text, p.full_name, s.role, s.granted_at
    from public.staff_roles s join auth.users u on u.id = s.user_id left join public.profiles p on p.user_id = s.user_id
    order by s.granted_at;
end;
$$;
revoke all on function public.admin_list_staff() from public, anon;
grant execute on function public.admin_list_staff() to authenticated;

create or replace function public.admin_set_staff_role(p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['super_admin']);
  target uuid;
  old_role text;
begin
  if p_role is not null and p_role not in ('support_advisor', 'platform_admin', 'super_admin') then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  select id into target from auth.users where lower(email) = lower(btrim(p_email));
  if target is null then raise exception 'No account with that email' using errcode = 'P0002'; end if;
  if target = (select auth.uid()) then raise exception 'You cannot change your own role' using errcode = '42501'; end if;
  select role into old_role from public.staff_roles where user_id = target;
  if p_role is null then
    delete from public.staff_roles where user_id = target;
    perform private.staff_audit(v_role, 'staff.role_revoked', target, 'user', target, jsonb_build_object('role', old_role));
  else
    insert into public.staff_roles (user_id, role, granted_by) values (target, p_role, (select auth.uid()))
    on conflict (user_id) do update set role = excluded.role, granted_by = excluded.granted_by, granted_at = now();
    perform private.staff_audit(v_role, 'staff.role_granted', target, 'user', target, jsonb_build_object('role', p_role, 'previous', old_role));
  end if;
end;
$$;
revoke all on function public.admin_set_staff_role(text, text) from public, anon;
grant execute on function public.admin_set_staff_role(text, text) to authenticated;

create or replace function public.admin_audit_log(p_limit int default 100, p_before bigint default null, p_prefix text default null)
returns table (id bigint, occurred_at timestamptz, actor_role text, action text, actor text, target text, details jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role text := private.require_staff(array['super_admin']);
begin
  perform private.staff_audit(v_role, 'admin.audit_viewed', null, null, null, jsonb_build_object('prefix', p_prefix));
  return query
    select a.id, a.occurred_at, a.actor_role, a.action,
           left(a.actor_id::text, 8), left(a.target_user_id::text, 8),
           -- Details are shown for staff actions only; user events may describe personal settings.
           case when a.actor_role <> 'user' then a.details else '{}'::jsonb end
    from public.audit_log a
    where (p_before is null or a.id < p_before) and (p_prefix is null or a.action like p_prefix || '%')
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 100), 1), 500);
end;
$$;
revoke all on function public.admin_audit_log(int, bigint, text) from public, anon;
grant execute on function public.admin_audit_log(int, bigint, text) to authenticated;
