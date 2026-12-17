-- Phase 7: notification delivery (email, push, in-app), quiet hours, discreet mode.

alter table public.profiles
  add column quiet_hours_start time not null default '22:00',
  add column quiet_hours_end time not null default '07:00',
  add column discreet_notifications boolean not null default false;
grant update (quiet_hours_start, quiet_hours_end, discreet_notifications) on public.profiles to authenticated;

-- Digests and reminders also appear in the in-app alert list.
alter table public.alerts drop constraint alerts_kind_check;
alter table public.alerts add constraint alerts_kind_check check (kind in (
  'budget_threshold', 'budget_exceeded', 'goal_achieved', 'goal_behind', 'unusual_transaction',
  'daily_summary', 'weekly_summary', 'monthly_summary', 'quarterly_report', 'upcoming_recurring'));

-- One row per message per channel. Written only by the server's scheduled job (service role); users can
-- read their own delivery history. The unique key is what prevents duplicate notifications.
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('daily_summary', 'weekly_summary', 'monthly_summary', 'budget_alert',
    'unusual_transaction', 'upcoming_recurring', 'quarterly_report')),
  channel text not null check (channel in ('email', 'push')),
  dedupe_key text not null check (length(dedupe_key) <= 200),
  status text not null check (status in ('sent', 'skipped', 'failed')),
  reason text check (length(reason) <= 200),
  title text not null check (length(title) <= 200),
  created_at timestamptz not null default now(),
  unique (user_id, channel, dedupe_key)
);
create index notifications_user_recent on public.notifications (user_id, created_at desc);
grant select on public.notifications to authenticated;
grant all on public.notifications to service_role;
alter table public.notifications enable row level security;
create policy notifications_own_select on public.notifications for select to authenticated using (user_id = (select auth.uid()));

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  user_agent text check (length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_success_at timestamptz
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
grant select, insert, delete on public.push_subscriptions to authenticated;
grant all on public.push_subscriptions to service_role;
alter table public.push_subscriptions enable row level security;
create policy push_own_select on public.push_subscriptions for select to authenticated using (user_id = (select auth.uid()));
create policy push_own_insert on public.push_subscriptions for insert to authenticated with check (user_id = (select auth.uid()));
create policy push_own_delete on public.push_subscriptions for delete to authenticated using (user_id = (select auth.uid()));
