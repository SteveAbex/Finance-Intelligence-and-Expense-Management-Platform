# Phase 4 QA: personal finance dashboard and analytics

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17, GoTrue, Storage, Realtime) in Docker, Next.js 16.5.3 production build, Google Chrome for Testing 158 via Playwright.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors; 27 routes |
| Unit tests (Vitest) | Pass | 96 of 96 (12 new): period resolution incl. financial-year quarters and years, custom ranges and fallbacks, hand-calculated controlled dataset (income, expenses, net, savings rate, category shares, payment method, fixed/variable, essential/discretionary), series buckets summing to period totals, balance history, currency conversion of balances, budget proration |
| Database tests (pgTAP) | Pass | 86 of 86 (9 new): summary aggregation, category defaults for flags, workspace isolation of both dashboard functions, ten-year range cap, daily wallet flows |
| End-to-end, dashboard (desktop) | Pass | 6 of 6: every overview card matches hand calculation (below), charts and tables, period presets, custom range, account filter, invalid range fallback, live update from a second browser (add and delete), dark mode, empty state |
| Financial calculations | Pass | Expected vs actual below |
| Performance | Pass (local) | 20,000 transactions: dashboard month 1.2 s, year 1.7 s, two-year custom 1.4 s; transaction list 0.7 s; search 1.2 s; full CSV export 4.5 s |
| Regression: Phases 2 and 3 | Pass | 30 of 30 (one Phase 2 assertion updated because the loan now also appears as Total debt) |
| Responsive: laptop, tablet, Android phone, iPhone-sized viewport | Pass | 8 of 8 (dashboard included) |

Total end-to-end: 45 of 45 passed.

## Controlled dataset: expected vs actual (this month)

Data: salary ₦650,000; rent ₦120,000; groceries ₦45,000 (cash); restaurant ₦25,000 (card) with ₦5,000 refund; ATM transfer ₦20,000; savings contribution ₦50,000; car loan repayment ₦30,000 of which ₦4,000 interest. Previous month: income ₦600,000, groceries ₦210,000. Monthly budget ₦400,000.

| Metric | Hand calculation | Dashboard |
| --- | --- | --- |
| Total income | ₦650,000.00 (+8.3% vs ₦600,000) | ₦650,000.00, ▲ 8.3% |
| Total expenses | 120,000 + 45,000 + 25,000 − 5,000 + 4,000 = ₦189,000.00 (−10.0%) | ₦189,000.00, ▼ 10.0% |
| Net cash flow | 650,000 − 189,000 = ₦461,000.00 | ₦461,000.00 |
| Savings rate | 50,000 / 650,000 = 7.7% | 7.7% |
| Available balance | Bank 900,000 + cash 0 = ₦900,000.00 | ₦900,000.00 |
| Total savings | ₦50,000.00 | ₦50,000.00 |
| Total debt | 500,000 − 26,000 principal = ₦474,000.00 | ₦474,000.00 |
| Budget used | 189,000 / 400,000 = 47% | 47% |
| Category share, rent | 120,000 / 189,000 = 63% | 63% |
| Essential / discretionary | 165,000 / 20,000 (+4,000 interest) | ₦165,000.00 / ₦20,000.00 / ₦4,000.00 |

The ₦20,000 transfer and the ₦50,000 savings contribution are not counted as income or spending anywhere.

## Behaviour notes

- Figures come from `ledger_summary` (SQL aggregation per day and dimension, under row-level security) and the deterministic functions in `src/lib/domain`; nothing is estimated.
- Live updates: the dashboard subscribes to its workspace's transaction and account changes over Supabase Realtime with the user's own token, so row-level security filters events; it also refreshes when the tab becomes visible or the device comes back online.
- Budget used is based on the monthly budget from onboarding, prorated for non-monthly periods. Category budgets arrive in Phase 5.
- Foreign-currency balances are converted with the latest daily rate (up to 7 days old); accounts with no rate are listed as not included rather than guessed.
- Charts use a colour-blind-checked palette (validated for light and dark surfaces), legends, visible amounts and a "View as table" for every chart.

## Not yet tested

- Realtime and performance on hosted Supabase and Vercel (local numbers only).
- Real iPhone Safari and WebKit.
- Concurrent-user load testing: Phase 11.

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Savings growth uses today's exchange rates for past months on foreign-currency savings accounts | Low | Use month-end rates once the daily FX feed runs (Phase 7) |
| Goals card shows targets only, not progress | Low | Phase 5 |
