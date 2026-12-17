# Final QA and security verification report

Date: 2026-12-17. Build: branch `phase-2-3-foundation` (PR 1), Phases 2 to 11.
Environment: local Supabase CLI stack (Postgres 17, Auth, Storage, Realtime, Mailpit), freshly reset from migrations; Next.js 16.5.3 production build; Google Chrome for Testing through Playwright on five device profiles (desktop 1440×900, laptop 1280×720, tablet, Android phone, iPhone-sized viewport).

"Pass" means an automated test exercised the feature and passed in this environment. Anything that needs a live account, a real device or the hosted services is marked "Not tested" with the reason, and is listed in the pre-launch checklist at the end.

## Summary table

| Test area | Status | Evidence | Not covered yet |
| --- | --- | --- | --- |
| Authentication | Pass | Sign-up with email confirmation, sign-in, wrong password, password rules, forgot and reset password by email link, two-step verification (TOTP) enrolment and step-up, sign out and sign out everywhere, brute-force lock after 8 failures per email, account deletion (Phase 2 and 9 suites) | Real email delivery through Resend; Supabase Auth on the hosted project |
| Transactions | Pass | All 9 kinds, multi-currency with exact wallet amounts and rate source, repeat schedules, receipts, duplicate warning, CSV and Excel import with preview and duplicate skipping, CSV and Excel export, search and filters, delete and undo, offline entry with encrypted queue and no duplicates on retry (Phase 3 and 10 suites) | Daily rates from the live feed (unit-tested with a mocked feed; storage checked against the local database) |
| Financial calculations | Pass | Integer minor units throughout; transfers never counted as income or expense (enforced in the database); FX conversions with half-away-from-zero rounding; savings rate, net cash flow, budget use, goal pace and quarterly scores unit-tested and checked against database totals (Vitest 226, pgTAP 167) | None |
| Dashboard | Pass | All stats and charts for every period, account filter, table views, dark mode, live update from a second device, and an offline entry from a phone appearing live on desktop (Phase 4 and 10 suites) | None |
| Notifications | Partially tested | In-app alerts, budget thresholds, quiet hours, discreet mode, email through the local mail server, push subscription saved and removed, scheduled job run with its secret, quarterly report PDF and Excel (Phase 5 and 7 suites) | Real push to a phone; production email through Resend; Vercel Cron triggering on schedule |
| AI recommendations | Partially tested | 12 leakage detectors and their evidence; every number comes from the rules engine; the Claude wording path runs with a mocked client, including the number-match guard that discards wording with any number not in the facts; consent gate; fixed wording when AI is off (Phase 6 suite) | A real Claude API call (no key in this environment) |
| Admin dashboard | Pass | Role separation (advisor, platform admin, super admin), two-step verification required in SQL, platform analytics, anonymised behaviour with groups under 20 suppressed in SQL, consent-only aggregates, recommendations with evidence, user-granted time-limited advisory access with every view visible to the user, staff management, append-only audit log (Phase 8 suite, 28 database tests) | Figures at production scale (tested with 70 users and 20,000 transactions) |
| Data security | Pass (app and database); hosting Not tested | Row-level security on every table and a cross-tenant isolation sweep; no function callable signed out; pinned search paths; per-request nonce CSP with no inline scripts; HSTS and other headers; XSS and SQL injection attempts inert; rate limits on sign-in failures, 2FA, resets, exports, downloads, uploads, imports and admin writes, stored as keyed hashes; audit log immutable; retention job; full personal data export; offline data encrypted with a non-extractable device key and wiped on sign-out; service worker caches no financial data (Phase 9 and 10 suites) | Encryption at rest, backups and point-in-time recovery on the hosted Supabase project; TLS on the live domain; a third-party penetration test |
| Mobile responsiveness | Pass (emulated) | Every public and app page fits each of the five device profiles with no sideways scrolling; touch targets at least 44 px; installable manifest, icons and service worker; offline page (responsive and Phase 10 suites) | Real iPhone in Safari (WebKit cannot run here); real Android install prompt |
| Performance | Pass | 20,000 transactions in one account: dashboard month 1.0 s, year 1.5 s, two years 1.3 s; transactions list 0.5 s; search 0.6 s; CSV export of all 20,000 rows 4.7 s (limits: 3 s per page, 15 s for a full export) | Production latency from Nigeria to the chosen Supabase and Vercel regions |

## Totals (final run)

| Check | Result |
| --- | --- |
| Type check (`tsc --noEmit`) | 0 errors |
| Lint (ESLint) | 0 errors, 0 warnings |
| Production build | Pass |
| Unit tests (Vitest) | 226 of 226 |
| Database tests (pgTAP) | 167 of 167, 8 files |
| End-to-end tests (Playwright) | 99 of 99 across 5 device profiles |
| Dependency audit (`npm audit --omit=dev`) | 0 critical, 0 high, 5 moderate (one issue: `glob` inside `archiver`, used by the Excel library to write files; the flaw concerns `ignore` patterns with braces in the path, which the app never passes). Accepted; recheck when `exceljs` updates |

## Bugs found and fixed in Phases 10 and 11

1. **Daily exchange rates were never loaded.** The design called for a daily rates feed, but only the table and lookup existed, so every cross-currency entry without a wallet amount asked the person for a rate. Added a once-a-day load in the scheduled job (Open Exchange Rates), with cross rates computed in integers; skipped safely without a key.
2. The offline form let an expense be saved without a category, which the server then refused. It now requires one, as the online form does.
3. The unsent-entries warning at sign-out pushed the header sideways on phones. It is now a panel with a "Stay signed in" option.
4. The sign-out check for unsent entries sat inside a block that always submitted the form. Fixed.
5. A test navigated away before the new sign-out finished clearing device data; the test now waits.

Earlier phases' bugs are recorded in `docs/qa/phase-2.md` to `phase-10.md`.

## Security verification checklist

| Control | Result |
| --- | --- |
| Every public table has row-level security | Verified (pgTAP, schema-wide) |
| One user cannot read or change another's data | Verified (isolation sweep over every table, and through the app) |
| Signed-out access to any private page or endpoint | None (redirect or 401, no data) |
| Admin functions without a role or without two-step verification | Refused in SQL |
| Aggregates on fewer than 20 people | Suppressed in SQL |
| Advisor access without a live grant from the person | Refused; every access audited and shown to the person |
| Audit log edit or delete | Refused by a database trigger |
| Script injection (stored XSS) | Rendered as text; CSP blocks inline scripts |
| SQL injection | Inert; queries are parameterised |
| Password guessing | Locked after 8 failures per email in 15 minutes |
| Secrets in the repository | None; GitHub push protection on; keys only in environment variables |
| Data cached in the browser by the service worker | Public offline page and static files only |
| Data stored by the offline queue | Encrypted (AES-GCM, non-extractable key), deleted on sign-out |
| AI sees personal data | No: de-identified facts only, with consent; output numbers checked |
| Data export and deletion (NDPA rights) | Working; export includes every table holding the person's data |

## Pre-launch checklist (needs accounts, devices or people)

1. Create the Supabase and Vercel projects and follow `docs/deployment.md`.
2. Resend account and verified domain; check real confirmation, reset and notification emails.
3. Generate VAPID keys; check real push on an Android phone and an installed iPhone app.
4. Optional keys: Anthropic (AI wording; check a real response passes the number guard) and Open Exchange Rates (daily rates).
5. Confirm encryption at rest, daily backups and point-in-time recovery on the Supabase plan.
6. Run the smoke test in `docs/deployment.md` section 4 on the live domain, including an offline entry on a phone.
7. Legal review of the privacy notice and terms under the NDPA 2023 (data hosted outside Nigeria, DPO contact, NDPC registration if required).
8. Decide the product name and domain, and replace "Finance Intelligence" if needed.
9. Consider an independent penetration test before marketing the product widely.
