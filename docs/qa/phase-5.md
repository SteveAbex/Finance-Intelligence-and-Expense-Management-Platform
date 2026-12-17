# Phase 5 QA: budgets and financial goals

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17, GoTrue, Storage, Realtime) in Docker, Next.js 16.5.3 production build, Google Chrome for Testing 158 via Playwright.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors, 0 warnings; 29 routes |
| Unit tests (Vitest) | Pass | 105 of 105 (9 new): budget spend incl. subcategories, refunds and debt interest, warning and over states, month-end projection, daily allowance, past months, alert wording and de-duplication keys, goal progress, monthly and weekly recommendations, straight-line pace, achieved and overdue goals |
| Database tests (pgTAP) | Pass | 99 of 99 (13 new): onboarding budget becomes the overall budget once, one budget per category, spending categories only, cross-workspace rejection, contribution checks, alerts unique per period, alerts cannot be deleted but can be marked read, isolation between users |
| End-to-end, budgets and goals (desktop) | Pass | 8 of 8: overall and category budgets with hand-checked figures, duplicate and invalid amounts, alerts on dashboard raised once and dismissible, a new expense crossing a budget raises an alert, edit and remove, dashboard budget card, goal with starting amount, contributions and withdrawals, goal linked to a savings account completing automatically with an alert, validation, isolation |
| Regression: Phases 2 to 4, performance | Pass | 37 of 37 |
| Responsive: laptop, tablet, Android phone, iPhone-sized viewport | Pass | 8 of 8 (budgets and goals pages included; navigation now Home, Transactions, Budgets, Goals, Settings) |

Total end-to-end: 53 of 53 passed.

## Expected vs actual

| Check | Hand calculation | App |
| --- | --- | --- |
| Overall budget used | 45,000 + 20,000 + 15,000 = 80,000 of 400,000 = 20% | ₦80,000.00 of ₦400,000.00, 20% used |
| Food budget (groceries + eating out) | 65,000 of 80,000 = 81.25%, threshold 80% → warning | ₦65,000.00, 81% used, alert raised |
| Transportation budget | 15,000 of 10,000 → over by 5,000 | Over by ₦5,000.00, "exceeded" alert |
| Entertainment after a ₦25,000 expense | 25,000 against 20,000 | Alert: "₦25,000.00 against a ₦20,000.00 budget" |
| Dashboard budget used | 105,000 of 400,000 = 26% | 26% |
| Goal ₦1,000,000, ₦100,000 already saved | 10%, ₦900,000 remaining | 10%, ₦900,000.00 |
| After +₦150,000 then −₦50,000 | ₦200,000 = 20% | ₦200,000.00, 20% |
| Goal tracking a savings account (₦200,000 of ₦300,000) | 67%; +₦100,000 contribution → achieved | 67%, then Achieved and "Goal reached" alert |
| Unit dataset: ₦900,000 left, 7 months to 30 Jun 2027 | 900,000 / 7 = ₦128,571.43 a month | ₦128,571.43 |

## Behaviour notes

- Budgets are monthly, in the base currency. Category budgets include subcategories; refunds reduce spending; transfers, savings and investments never count; debt interest counts toward the overall budget only.
- Projections ("on pace for") are labelled as estimates and use the straight-line pace so far this month.
- Alerts are raised when a budget reaches its threshold (50–100%, default 80%) and again when it is exceeded, at most once per budget per month, and when a goal is reached. They are raised after any transaction change, import, budget change or dashboard visit. Delivery by email and push is Phase 7.
- A goal either tracks a linked account's balance (same currency required) or a starting amount plus recorded contributions and withdrawals.

## Not yet tested

- Alert delivery by email and push (Phase 7), and alerts raised by the scheduler when no one opens the app (Phase 7).
- Hosted Supabase and Vercel; real iPhone Safari.

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Budgets are monthly only (no weekly or custom-period budgets, no rollover) | Low | Revisit after feedback |
| Recurring schedules can be stopped but not edited | Low | Carried from Phase 3 |
