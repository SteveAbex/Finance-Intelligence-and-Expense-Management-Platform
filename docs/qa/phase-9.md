# Phase 9 QA: security hardening and data protection

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17), freshly reset from migrations; Next.js 16.5.3 production build; Google Chrome for Testing via Playwright.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors, 0 warnings; every route is rendered per request (required for the nonce policy) |
| Unit tests (Vitest) | Pass | 211 of 211 (5 new): policy contents in production and development, nonce randomness, rate-limit keys never contain the email or IP |
| Database tests (pgTAP) | Pass | 167 of 167 (18 new); see "Database security checks" |
| Security headers and script policy | Pass | Every response has a per-request nonce policy (`script-src 'self' 'nonce-…' 'strict-dynamic'`, no unsafe-inline or unsafe-eval for scripts, `frame-ancestors 'none'`, `object-src 'none'`), HSTS, X-Frame-Options DENY, nosniff, strict referrer policy, no X-Powered-By; every script tag carries the nonce; nonce differs per request |
| App works under the policy | Pass | Dashboard (charts), transactions and transaction detail load with zero policy violations in the console; full regression passes with the policy on |
| Cross-site scripting | Pass | A description containing `<img onerror>` and `<script>` and a note containing `<svg onload>` are shown as text; no injected code ran |
| SQL injection | Pass | `' OR 1=1 --` as a search returns the normal "no results" page (all queries are parameterised; no SQL is built from text in the app) |
| Brute-force protection | Pass | After 8 wrong passwords for one email in 15 minutes, sign-in is refused even with the right password; another account signs in normally |
| Download rate limits | Pass | 30 quarterly-report downloads in an hour succeed; the 31st returns 429 with Retry-After |
| Data export (NDPA right of access and portability) | Pass | Export now includes transactions, tags, receipts list, recurring rules, imports, budgets, goal contributions, alerts, insights, notifications sent, push devices, advisory permissions and notes, consents, data requests and security activity; only the caller's own rows |
| Signed-out access to private endpoints | Pass | Export, transaction export, quarterly report and receipts redirect to sign-in or return 401 with no data; the scheduled job returns 401 without its secret |
| Regression: Phases 2 to 8 | Pass | All previous end-to-end tests (74 of 74 in total) |
| Performance, 20,000 transactions | Pass | Dashboard month 1.3 s, year 1.5 s, two years 1.4 s, transactions 0.5 s, search 0.7 s, CSV export 3.6 s |
| Encryption at rest, backups, point-in-time recovery | Not tested | Provided by the hosted Supabase project (AES-256 at rest; daily backups, PITR on paid plans); to verify when the project exists (Phase 11) |
| HTTPS in production | Not tested | HSTS and upgrade-insecure-requests are sent; actual TLS depends on the Vercel deployment |

## Database security checks (pgTAP)

| Check | Result |
| --- | --- |
| Every public table has row-level security | 0 without |
| Every security-definer function pins its search path | 0 without |
| Functions callable by signed-out visitors | 0 |
| Tables readable by signed-out visitors | currencies only |
| TRUNCATE / REFERENCES / TRIGGER for client roles | 0 (removed; TRUNCATE bypasses row-level security) |
| Private tables readable by clients | 0 |
| Rate-limit windows | 3rd request over a limit of 2 is blocked; keys are independent; failures can be counted without adding one; users cannot call it |
| Audit log | Cannot be edited or deleted, even by the service role; account deletion still replaces ids with a one-way hash |
| Retention | Server errors older than 90 days are removed |
| Tenant isolation sweep | Another user sees 0 of the owner's rows across every table with a workspace |

## What changed

- **Script policy**: moved from a static policy with `'unsafe-inline'` scripts to a per-request nonce with `'strict-dynamic'` (set in `src/proxy.ts`). Added worker-src, manifest-src, frame-src, Cross-Origin-Resource-Policy and DNS-prefetch-off.
- **Rate limits** (`src/lib/security/rate-limit.ts`, stored in `private.rate_limits` under a keyed hash, so no raw IP or email is kept): failed sign-ins (8 per email and 50 per IP address per 15 minutes; IP limits are generous because mobile networks share addresses), failed two-step codes (8 per 15 minutes), sign-up and password-reset requests, password changes, data and transaction exports, report downloads, receipt uploads, imports, account deletion, advisory sharing and admin actions. These sit on top of Supabase Auth's own limits. If the limit store is unreachable, requests are allowed rather than locking everyone out.
- **Audit log** is append-only at the database level. Executing new functions now needs an explicit grant (default privileges revoked).
- **Retention**: activity and notification log 13 months, server errors 90 days, rate-limit windows 2 days, expired advisory permissions 2 years. Runs with the scheduled job.
- **Privacy notice** updated: activity data, AI processing (de-identified, consent only), retention, protection measures, breach notification to the NDPC within 72 hours, processors, contact (to be completed before launch).
- **Dependencies**: `npm audit` high-severity findings (unzipper Zip Slip, via exceljs) removed by overriding unzipper to 0.12 and uuid to 11; Excel export, import and report tests pass.

## Already in place from earlier phases (re-checked)

Password rules (10+ characters, upper, lower, digit) and re-authentication for password changes; email confirmation; TOTP two-step verification enforced by the database (aal2) once enrolled; refresh-token rotation; sign out everywhere; receipts checked by file signature (not the browser's type), 10 MB limit, private bucket, 60-second signed links; CSV/Excel formula-injection protection; consent history; account deletion with cascade.

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| 5 moderate `npm audit` findings remain (glob via exceljs → archiver); the vulnerable code path (glob patterns with braces in the working directory) is not used | Low | Recheck when exceljs updates |
| Style policy still allows inline styles (needed by chart and Next.js style attributes); styles cannot run code | Low | Accepted |
| Session lifetime limits (time-box, inactivity timeout) are Supabase paid-plan settings | Medium | Turn on in the hosted project: 7-day time-box, 24-hour inactivity (Phase 11) |
| CAPTCHA on sign-up is not enabled | Low | Add Turnstile in the hosted project if abuse appears |
| Privacy notice and legal basis need review by a Nigerian data protection practitioner; DPO contact to be added | Medium | Before public launch |
