# Phase 7 QA: notifications and quarterly financial health assessment

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17) in Docker, freshly reset from migrations; Mailpit as the email server; Next.js 16.5.3 production build; Google Chrome for Testing via Playwright. No Anthropic, Resend or Vercel accounts were configured.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors, 0 warnings; adds /reports, /api/reports/quarterly, /api/cron/notifications |
| Unit tests (Vitest) | Pass | 194 of 194 (28 new): quiet hours across midnight, scheduling (daily, weekly Mon–Sun, monthly, financial-year quarter, tomorrow's payments), channel decisions (quiet hours, daily push cap of 5, no device, no email, threshold, nothing to report), discreet wording, HTML escaping; daily/weekly/monthly digests and the quarterly assessment against hand-calculated datasets |
| Database tests (pgTAP) | Pass | 121 of 121 (8 new): users read only their own delivery log and cannot write it; one log row per user, channel and message; push subscriptions owned by the user and https only; new profile settings editable, protected columns still rejected |
| Scheduled job security | Pass | Missing or wrong secret returns 401 (constant-time comparison); response contains counts only |
| Emails: daily, weekly, monthly, quarterly, payments due | Pass | Exactly 5 emails received in Mailpit with hand-checked figures; a second run sends nothing (no duplicates) |
| In-app copies and delivery history | Pass | Monthly report shown in dashboard alerts; history shows "Email · sent" and "Push · failed" |
| Push delivery attempt and failure logging | Pass | Budget alert sent to a registered (unreachable) device; failure recorded, not retried as a duplicate |
| Settings: thresholds, quiet hours, discreet mode | Pass | Saved and shown after reload; negative amounts rejected with a clear message |
| Discreet mode, quiet hours, thresholds | Pass | Discreet email has no amounts; push held during quiet hours (not recorded, so it goes out later); ₦15,000 day below a ₦20,000 threshold is skipped |
| Quarterly report page | Pass | 8 indicators with text labels, comparison, months and categories tables, all 10 sections; hand-checked figures |
| Quarterly PDF and Excel downloads | Pass | Valid PDF; Excel has Summary, Comparison, Months, Categories, Report sheets with correct amounts; bad quarter label returns 400 |
| Regression: Phases 2 to 6 | Pass | All previous end-to-end tests |
| Performance, 20,000 transactions | Pass | Fresh database: dashboard month 1.7 s, year 2.1 s, two years 1.6 s, transactions 0.5 s, search 0.8 s, CSV export 6.5 s (limits 3 s pages, 15 s export). See note below |
| Responsive: laptop, tablet, Android phone, iPhone-sized viewport | Pass | No horizontal overflow on any page, /reports included |
| Real push to a phone or browser | Not tested | Needs a real browser with the service worker and a device; planned for Phase 10 (PWA) |
| Production email through Resend | Not tested | Needs a Resend account and a verified sending domain. Mailpit path tested only |
| Vercel Cron triggering the job | Not tested | Needs a Vercel project. The job was called directly with the secret |
| AI wording in summaries | Not tested | Summaries use fixed wording; the Phase 6 Claude path still needs an API key |

Total end-to-end: 63 of 63 passed (full run, all device profiles).

## Expected vs actual (end-to-end dataset)

Dataset: ₦500,000 salary, ₦150,000 rent, ₦50,000 groceries and a ₦50,000 transfer to savings every month for 6 months; ₦20,000 shoes last Monday; ₦7,500 lunch today; Netflix ₦4,400 due tomorrow.

| Check | Hand calculation | App |
| --- | --- | --- |
| Monthly report (November) | Income ₦500,000; expenses ₦200,000; net ₦300,000; savings 50,000 / 500,000 = 10% | "Income ₦500,000.00, expenses ₦200,000.00, net cash flow ₦300,000.00." "Savings rate: 10%." |
| Daily summary | ₦7,500 spent today; Netflix due tomorrow | "Spent today: ₦7,500.00." "Due tomorrow: Netflix (₦4,400.00)." |
| Weekly summary | Last Monday–Sunday expenses (shoes plus anything else that week) | Matches the sum computed by the test |
| Quarterly (July–September) | Income 3 × ₦500,000 = ₦1,500,000; expenses 3 × ₦200,000 = ₦600,000 | "you earned ₦1,500,000.00 and spent ₦600,000.00"; same in the page and the Excel Comparison sheet |
| Savings indicator | 10% saved against a 20% target | "10%", rated "Fair" |
| Savings strategy | Target 20% of ₦500,000 = ₦100,000; saved ₦50,000; gap ₦50,000 | "Saving an extra ₦50,000.00 a month would bring you to your 20% target" |
| Transfers to savings | Not income or expense | Excluded from income and expenses everywhere |

## Behaviour notes

- One scheduled job (every 5 minutes) first creates due recurring transactions, then for each user works out what is due in that user's own time zone: daily summary after the chosen time; weekly summary for the previous Monday to Sunday; monthly report for the previous month; quarterly report for the previous financial-year quarter; payments due tomorrow; plus new budget, goal and unusual-payment alerts from the last 3 days.
- Each message is sent at most once per user and channel (database-enforced). Push is capped at 5 a day and held during quiet hours. Days below a user's threshold, and days with nothing to report, are skipped and logged.
- Discreet mode removes all amounts from email and push. Emails escape all user text. Push only goes to https endpoints the user registered.
- Quarterly assessment: income stability, expense growth, savings performance, cash flow, debt burden, budget discipline, discretionary spending and goal achievement, each rated Healthy / Fair / Needs attention with a text label and the figure behind it. Projections are labelled as estimates. Every number comes from the rules engine.

## Known issues and limits

| Issue | Severity | Plan |
| --- | --- | --- |
| The job processes all users in one call (50-second budget, remaining count reported) | Medium at scale | Batch or queue per user before launch with many users (Phase 11) |
| Vercel Hobby plan allows only daily cron jobs | Medium | Needs Vercel Pro for 5-minute runs, or an external scheduler |
| Budgets have no history; the quarterly report compares against the current budget | Low | Add budget history later |
| The quarterly report lists current insights, not those of that quarter | Low | Store insights per quarter later |
| Dashboard timings rise on a test database after many repeated 20,000-row seeds (up to 4.5 s), returning to 1.6–2.1 s after a reset | Low (test environment) | Re-measure on the real Supabase project in Phase 11 |
