-- Phase 9: rate limiting, data retention and extra hardening.

-------------------------------------------------------------------------------
-- Rate limits (fixed windows). Keys are built on the server from a salted hash of the IP address or
-- the user id, so no raw IP addresses are stored. Only the service role can call the function, so a
-- user cannot use up someone else's allowance.
-------------------------------------------------------------------------------
create table private.rate_limits (
  key text not null check (length(key) <= 200),
  window_start timestamptz not null,
  hits int not null default 1,
  primary key (key, window_start)
);
create index rate_limits_window on private.rate_limits (window_start);

create or replace function public.check_rate_limit(p_key text, p_limit int, p_window_seconds int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  ws timestamptz;
  n int;
begin
  if p_limit < 1 or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid limit' using errcode = '22023';
  end if;
  ws := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  insert into private.rate_limits (key, window_start) values (p_key, ws)
  on conflict (key, window_start) do update set hits = private.rate_limits.hits + 1
  returning hits into n;
  return n <= p_limit;
end;
$$;
revoke all on function public.check_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.check_rate_limit(text, int, int) to service_role;

-- Current count in this window without adding to it (used to count failed sign-ins only).
create or replace function public.rate_limit_hits(p_key text, p_window_seconds int)
returns int
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select hits from private.rate_limits
    where key = p_key and window_start = to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)), 0);
$$;
revoke all on function public.rate_limit_hits(text, int) from public, anon, authenticated;
grant execute on function public.rate_limit_hits(text, int) to service_role;

-------------------------------------------------------------------------------
-- Retention: operational data is kept only as long as it is useful.
--   activity rows 13 months, delivery log 13 months, server errors 90 days, rate-limit windows 2 days,
--   expired or revoked advisory permissions and their notes 2 years.
-- Financial records are kept until the user deletes them or their account.
-------------------------------------------------------------------------------
create index if not exists notifications_created on public.notifications (created_at);

create or replace function public.run_retention()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a int; n int; e int; r int; g int;
begin
  delete from public.user_activity where day < (now() - interval '13 months')::date;
  get diagnostics a = row_count;
  delete from public.notifications where created_at < now() - interval '13 months';
  get diagnostics n = row_count;
  delete from public.app_errors where occurred_at < now() - interval '90 days';
  get diagnostics e = row_count;
  delete from private.rate_limits where window_start < now() - interval '2 days';
  get diagnostics r = row_count;
  delete from public.advisory_grants where coalesce(revoked_at, expires_at) < now() - interval '2 years';
  get diagnostics g = row_count;
  return jsonb_build_object('activity', a, 'notifications', n, 'errors', e, 'rate_limits', r, 'advisory', g);
end;
$$;
revoke all on function public.run_retention() from public, anon, authenticated;
grant execute on function public.run_retention() to service_role;

-------------------------------------------------------------------------------
-- Hardening
-------------------------------------------------------------------------------
-- Functions are not executable by everyone by default; each function grants what it needs.
alter default privileges in schema public revoke execute on functions from public;
alter default privileges in schema private revoke execute on functions from public;

-- Failed sign-ins and rate-limit blocks are recorded by the server (service role) for the audit log.
alter table public.audit_log drop constraint if exists audit_log_actor_role_check;
alter table public.audit_log add constraint audit_log_actor_role_check
  check (actor_role in ('user', 'support_advisor', 'platform_admin', 'super_admin', 'system', 'anonymous'));

-- The audit log is append-only, including for the service role used by the app.
create or replace function private.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Account deletion replaces ids with a one-way hash (see handle_user_deleted); nothing else may change.
  if tg_op = 'UPDATE' and new.id = old.id and new.occurred_at = old.occurred_at and new.action = old.action
     and new.actor_role = old.actor_role and new.details = old.details
     and (new.actor_id is not distinct from old.actor_id or new.actor_id = extensions.uuid_generate_v5('6ba7b811-9dad-11d1-80b4-00c04fd430c8'::uuid, 'deleted-user:' || old.actor_id::text))
     and (new.target_user_id is not distinct from old.target_user_id or new.target_user_id = extensions.uuid_generate_v5('6ba7b811-9dad-11d1-80b4-00c04fd430c8'::uuid, 'deleted-user:' || old.target_user_id::text)) then
    return new;
  end if;
  raise exception 'The audit log cannot be changed' using errcode = '42501';
end;
$$;
create trigger audit_log_no_update before update on public.audit_log for each row execute function private.audit_log_immutable();
create trigger audit_log_no_delete before delete on public.audit_log for each row execute function private.audit_log_immutable();

-- TRUNCATE is not subject to row-level security. The Data API cannot issue it, but remove it (and the
-- unused REFERENCES and TRIGGER privileges) from client roles anyway, now and for future tables.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;
