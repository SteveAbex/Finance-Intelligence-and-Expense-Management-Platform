# API documentation

The app has no public third-party API in version 1. It has three kinds of interface, all on the same origin:

1. **HTTP endpoints** under `/api` for downloads and the scheduled job (below).
2. **Server actions**: the forms in the app post to server functions (Next.js server actions). They are internal, change with each build and are not a stable API; each one checks the session again on the server.
3. **Database functions and tables** reached with the Supabase client and the person's own session. Row-level security limits every query to the caller's own workspace.

All money is in integer minor units (kobo for NGN, cents for USD) with a three-letter currency code. Dates are `YYYY-MM-DD` in the person's time zone.

## Authentication

- Sessions are Supabase Auth cookies (`sb-…`), set by sign-in and refreshed on every request by `src/proxy.ts`.
- People with two-step verification must reach `aal2` before any private page or endpoint; staff areas always require it.
- Signed-out calls to private endpoints get `401` (or a redirect to `/sign-in` for pages). No endpoint returns data without a session.

## HTTP endpoints

| Method and path | Who | Parameters | Response | Limits |
| --- | --- | --- | --- | --- |
| `GET /api/export` | Signed-in person | none | JSON file with all of the person's data (`format_version: 2`): profile, accounts, categories, transactions, tags, receipts list, recurring rules, imports, budgets, goals and contributions, alerts, insights, notifications, push devices, advisory permissions and notes, consents, data requests, security activity | 10 an hour; `429` with `Retry-After` |
| `GET /api/transactions/export` | Signed-in person | `format=csv\|xlsx` (default csv); optional `q` (search text) and `kind` | CSV (UTF-8) or Excel of matching transactions; logged as `data.exported` | 30 an hour |
| `GET /api/reports/quarterly` | Signed-in person | `q=2026-Q4` or `q=FY2026-Q2` (default current quarter); `format=pdf\|xlsx` (default pdf) | Quarterly assessment as PDF or Excel; `Cache-Control: private, no-store` | 30 an hour; `400` for a malformed quarter |
| `GET /api/receipts/{id}` | Owner of the receipt | `id` = attachment UUID | `303` redirect to a Storage link for the file that expires after 60 seconds | `404` for anything not the caller's |
| `GET /api/cron/notifications` | Scheduler only | Header `Authorization: Bearer $CRON_SECRET`; optional `user=<uuid>` to run one person | JSON counts only (`users`, `remaining`, `sent`, `skipped`, `failed`, `inApp`, `errors`, `ms`) | `401` without the secret |
| `GET /manifest.webmanifest`, `GET /sw.js` | Anyone | none | Install manifest; service worker | Public by design |

The scheduled job, every 5 minutes: posts due recurring transactions (up to yesterday, UTC), runs data retention, loads daily exchange rates once a day (when `FX_API_KEY` is set), then for each onboarded person refreshes budget alerts and insights and delivers in-app, email and push notifications within their quiet hours. It stops after 50 seconds and reports how many people remain for the next run.

## Database functions for signed-in people

Called with `supabase.rpc(name, args)` and the person's session. Each one is `security definer` with a fixed search path and checks the caller itself.

| Function | Arguments | What it does |
| --- | --- | --- |
| `complete_onboarding` | `payload` (profile, accounts, goals, notification choices, consents, consent version) | Creates the profile, accounts, starter categories and consents in one transaction |
| `ledger_summary` | `p_workspace`, `p_from`, `p_to` | Income, expenses, savings, debt and category totals for a period (transfers never count as income or expense) |
| `wallet_daily_flows` | `p_workspace`, `p_after` | Daily in and out per account, for balances and trends |
| `insight_rows`, `insight_fingerprint` | `p_workspace`, dates | Data for the rules engine; the fingerprint decides whether insights need recomputing |
| `record_activity` | `p_area` (home, transactions, budgets, goals, insights, reports, settings) | Counts one visit per area per day for anonymous feature-use figures |
| `log_user_event` | `event`, `details` | Adds a security or data event to the person's own history |
| `grant_advisory_access` | `p_scope` (`report` or `report_and_transactions`), `p_purpose`, `p_days` (7–30), `p_message` | Lets a support advisor see the person's figures for a limited time; one active grant at a time |
| `revoke_advisory_access` | `p_grant` | Stops sharing immediately |
| `my_staff_role` | none | The caller's staff role, if any, and whether the session is two-step verified |

## Database functions for staff

All require a staff role and an `aal2` session, are checked in SQL, and write to the append-only audit log.

| Function | Role | What it does |
| --- | --- | --- |
| `admin_platform_overview(p_from, p_to)` | platform_admin, super_admin | Users, active users, retention, engagement, delivery and error counts (no financial figures) |
| `admin_behaviour(p_from, p_to, p_country, p_currency, p_segment, p_wallet_type)` | platform_admin, super_admin | Anonymised spending patterns of consenting people; any group under 20 people is suppressed |
| `advisor_list_grants()` | support_advisor, super_admin | Active grants the person created |
| `advisor_open_grant(p_grant)` | support_advisor, super_admin | Opens a grant (the person can see each view) |
| `advisor_transactions(p_grant, p_from, p_to)` | support_advisor, super_admin | Transactions, only if the person shared them; at most 186 days and 500 rows |
| `advisor_add_note(p_grant, p_body)` | support_advisor, super_admin | Sends a note the person sees in Settings > Financial review |
| `admin_list_staff()`, `admin_set_staff_role(p_email, p_role)` | super_admin | Staff list; give, change or remove a role (`p_role` null removes) |
| `admin_audit_log(p_limit, p_before, p_prefix)` | super_admin | Reads the audit log |

Service-role only (scheduled job and server): `run_due_recurring(as_of)`, `run_retention()`, `check_rate_limit(p_key, p_limit, p_window_seconds)`, `rate_limit_hits(p_key, p_window_seconds)`.

## Tables reachable with a session

Row-level security restricts each to the caller's workspace or own rows: `profiles`, `workspaces`, `wallets`, `categories`, `transactions`, `tags`, `transaction_tags`, `attachments`, `recurring_rules`, `import_batches`, `budgets`, `goals`, `goal_contributions`, `alerts`, `insights`, `notification_preferences`, `notifications`, `push_subscriptions`, `consents`, `data_requests`, `advisory_grants`, `advisory_notes`, `workspace_members`. `insight_runs` and `staff_roles` are internal. `currencies` and `fx_rates` are readable reference data. `audit_log`, `user_activity`, `app_errors` and `private.*` are not readable by people.

Key rules enforced in the database (not only in the app): each transaction has exactly one kind; transfers, savings contributions, investments and debt movements need both accounts and are never income or expense; accounts and categories must belong to the same workspace; amounts are positive integers; `client_mutation_id` is unique, so an offline entry can never be saved twice.

## Errors

Endpoints return plain status codes: `400` bad parameters, `401` not signed in, `403` verification needed, `404` not found or not yours (the two are not distinguished), `429` too many requests with `Retry-After` in seconds, `500` unexpected (logged in the admin Errors view with route and error name only).
