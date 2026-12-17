# Phase 8 QA: administrator dashboard and aggregated platform analytics

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17), freshly reset from migrations; Next.js 16.5.3 production build; Google Chrome for Testing via Playwright.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors, 0 warnings; adds /admin, /admin/behaviour, /admin/recommendations, /admin/advisory, /admin/advisory/[id], /admin/staff, /admin/audit, /admin/verify, /settings/advisory |
| Unit tests (Vitest) | Pass | 206 of 206 (12 new): platform recommendation thresholds and wording with hand-checked figures, weighted comparison for irregular earners, period validation (rejects bad and injected input), error logging strips query strings, ids and messages |
| Database tests (pgTAP) | Pass | 149 of 149 (28 new); see "Security tests" below |
| Admin access control (end-to-end) | Pass | Ordinary user gets 404 on all 7 admin paths and sees no Admin link; staff without two-step verification are sent to a "verification required" page; each role sees only its own areas (platform admin: 404 on advisory, staff, audit; advisor: 404 on analytics and staff) |
| Platform analytics | Pass | Registered users match the database count; activity, retention, engagement, notification delivery, errors, feature use and support counts render; "Subscription performance: Not applicable" |
| Anonymised spending analytics | Pass | 24-person Kenya test group: group size 24, median savings rate 5% (₦15,000 of ₦300,000), 12 of 24 (50%) over a ₦100,000 budget, groceries rolled up to "Food and groceries" (100% of users); no names or descriptions appear; a 19-or-fewer group is suppressed |
| Platform recommendations | Pass | "Many users go over their monthly budget" (50% of 24) and "Most users are not reaching their savings targets" (100% of 24, median 5%) shown with evidence, initiative and measure |
| Consent-based advisory review | Pass | User shares (must tick consent; purpose, scope, 14 days), advisor sees only active grants, opens the review (summary, challenges, leakages, strategies, transactions because the user included them), sends a note; user sees the note and every access; stopping access hides it from the advisor at once (review URL returns 404) |
| Staff management and audit log | Pass | Super admin grants a role by email, cannot change their own role, unknown email rejected; audit log shows staff.role_granted with details and advisory.* events |
| Activity tracking | Pass | Areas opened are recorded once per day (dashboard, budgets) with no content |
| Regression: Phases 2 to 7 | Pass | All previous end-to-end tests |
| Performance, 20,000 transactions | Pass | Dashboard month 1.4 s, year 1.2 s, two years 1.2 s, transactions 0.5 s, search 0.7 s, CSV export 5.5 s (limits 3 s pages, 15 s export) |
| Responsive | Pass | All user pages on laptop, tablet, Android and iPhone viewports (including the new Financial review settings page via navigation); admin spending page fits a 390 px phone screen |
| Server error capture into the admin dashboard | Not tested end-to-end | The capture hook (Next.js onRequestError) and the cron logger are in place and the sanitiser is unit-tested; no test triggers a real server error |
| Admin analytics at production scale | Not tested | Functions were run on 70 users and 20,000 transactions only |

Total end-to-end: 68 of 68 passed (full run, all device profiles).

## Security tests (database, run as the real roles)

| Check | Result |
| --- | --- |
| Ordinary user calls platform analytics, behaviour analytics, advisory list, staff management | Rejected (42501) |
| Ordinary user reads staff roles or activity rows | Rejected (no access) |
| Platform admin with a session that is not two-step verified | Rejected |
| Platform admin lists advisory grants or changes staff roles | Rejected |
| Behaviour analytics: group of 19 | Suppressed |
| Behaviour analytics: users without consent | Not counted (22 of 25) |
| Category used by fewer than 20 people | Hidden |
| User creates a grant longer than 30 days, or inserts one directly | Rejected |
| A new grant replaces the old one | One active grant |
| Advisor asks for transactions on a report-only grant | Rejected |
| Advisor opens a review | Allowed, recorded, visible to the user |
| Advisor after the user revokes | Grant no longer listed |

## Design notes

- Roles: support advisor (advisory reviews only), platform administrator (platform analytics, anonymised patterns, recommendations; never individual data), super administrator (everything, plus staff roles and the audit log). Every staff function checks the role and a two-step-verified session inside the database.
- Anonymised analytics include only people who allowed "anonymous statistics", and every figure is computed over at least 20 people. Suppression happens in the database, so no page or API can bypass it. Amounts are shown only when a single currency is selected.
- People who may benefit from support are not identified to staff. Staff see a count; the person sees an in-app invitation on their Insights page and decides whether to share anything.
- Advisory access is created only by the person, for 7, 14 or 30 days, as a summary or summary plus transactions, and can be stopped at any time. Each open, transactions view and note is in the audit log and in the person's access history.
- Every admin page view is recorded in the append-only audit log (admin.overview_viewed, admin.behaviour_viewed, admin.audit_viewed, advisory.*).
- The first super administrator is created with `node --env-file=.env.local scripts/grant-staff-role.mjs <email> super_admin`; after that, roles are managed in the admin area.

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Budget-challenge figures use each person's current budget for every month (budgets have no history) | Low | Add budget history later |
| Behaviour analytics scan the period's transactions on every view | Medium at scale | Add a nightly aggregate table before launch with many users (Phase 11) |
| Activity is counted from the browser (once per area per day per tab session); blocked scripts are not counted | Low | Acceptable for product analytics |
| "User-selected demographic groupings" are limited to employment status and pay pattern; no age or gender is collected | Info | Add only with a lawful basis and consent |
