# Phase 6 QA: leakage detection and intelligence engine

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17) in Docker, freshly reset from migrations; Next.js 16.5.3 production build; Google Chrome for Testing via Playwright. No Anthropic API key was configured.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check, lint, production build | Pass | 0 errors, 0 warnings; 30 routes (adds /insights) |
| Unit tests (Vitest) | Pass | 166 of 166 (61 new): each of the 12 detectors with hand-calculated datasets, positive and negative cases; every template renders all seven parts; number-match guard; AI request shape and de-identification with a mocked client |
| Database tests (pgTAP) | Pass | 113 of 113 (14 new): one row per finding, unknown rule codes rejected, cross-workspace writes rejected, users can change only status and feedback, no deletes, isolation between users, engine fingerprint changes with data and date |
| End-to-end, insights (desktop) | Pass | 4 of 4: findings grouped by confidence with all seven parts and hand-checked figures; dashboard top insights and unusual-payment alert; confirm, dismiss, rate and "I'll do this" persist after reload; empty state for a new user |
| Regression: Phases 2 to 5 | Pass | all previous end-to-end tests |
| Performance, 20,000 transactions | Pass | Dashboard month 1.5 s, year 1.7 s, two years 2.0 s, transactions 0.7 s, search 1.1 s, CSV export 4.5 s (limit 3 s pages, 15 s export) |
| Responsive: laptop, tablet, Android phone, iPhone-sized viewport | Pass | No horizontal overflow on any page, /insights included; navigation now has 6 items |
| AI wording with a real Claude API call | Not tested | No API key in this environment. The code path is unit-tested with a mocked client only |

Total end-to-end: 57 of 57 passed.

## The 12 detectors

| Rule | Condition (all amounts in base currency) | Confidence |
| --- | --- | --- |
| Small frequent spending | 10 or more discretionary purchases in one category in 30 days, each under 2% of monthly income, together over 5% | Confirmed |
| Category overspend | This month so far above 130% of the median of the last 3 months (needs 3 months of history; skipped when the category's budget is already exceeded) | Confirmed |
| Unusual transaction | Above median + 3 × MAD (MAD at least 10% of median) and at least 1.5 × median, with 8 or more payments in the category in the previous 180 days | Potential |
| Forgotten subscription | Subscriptions category, same merchant and amount (±5%) for 3+ consecutive months, charged in the last 45 days, not confirmed in the last 90 days | Needs confirmation |
| Recurring increase | Same merchant for 4+ consecutive months, stable for 3 (±5%), latest more than 10% higher | Confirmed |
| Lifestyle inflation | Discretionary spending of the last 3 months up 15%+ on the 3 before, and at least 10 points faster than income | Potential |
| Impulse pattern | Non-essential spending in the 2 days after a payday (income of 25%+ of monthly income) above 3 × the usual 2-day amount, for at least 2 and at least half of paydays in 90 days | Needs confirmation |
| Excess discretionary | Last month's discretionary spending above 30% of that month's income | Confirmed |
| Budget threshold / exceeded | A budget past its alert level (default 80%) or over 100% this month; separate findings | Confirmed |
| Irregular spending | Last complete week above the mean + 2 standard deviations of the previous 11 weeks and 1.5 × the mean (8+ active weeks) | Potential |
| Rising obligations | Fixed costs plus debt repayments as a share of income rising for 3 consecutive months, by 5+ points | Confirmed |
| Savings decline | Savings rate falling for 3 consecutive months, by 5+ points | Confirmed |

Monthly income is the average of the last 3 complete months (or this month so far when there is no history). Discretionary means the category or transaction is marked non-essential; unknown counts as not discretionary.

## Expected vs actual (end-to-end dataset)

| Check | Hand calculation | App |
| --- | --- | --- |
| Monthly income | ₦500,000 salary in each of the last 3 months | ₦500,000 used as the base |
| Small eating-out purchases | 12 × ₦3,000 = ₦36,000 in 30 days; 36,000 / 500,000 = 7.2% → 7%; half = ₦18,000 | "12 small purchases… averaging ₦3,000.00… totalling ₦36,000.00", "7%", "about ₦18,000.00 a month" |
| Showmax subscription | ₦4,400 for 4 months; × 12 = ₦52,800 a year | "₦4,400.00 every month for 4 months", "₦52,800.00 a year" |
| Concert tickets | Earlier entertainment payments ₦10,000–₦12,000 (median ₦11,000); ₦40,000 ≈ 3.6 × | Flagged as Potential; dashboard alert "Unusual payment: Concert tickets" |
| ₦200,000 move to savings | A transfer, not spending | Not mentioned in any insight |

Unit datasets cover the other detectors (for example savings rate 20% → 16% → 12% → 8% on ₦500,000 income gives a ₦60,000 shortfall; obligations 24% → 36% of income).

## Behaviour notes

- Every number comes from the rules engine. Templates phrase the facts in seven parts: what we noticed, why it matters, financial impact, suggested action, practical plan, target, timeframe.
- AI wording is optional: used only when `ANTHROPIC_API_KEY` is set and the user allowed AI insights. The model (default `claude-opus-5-5`, with server-side refusal fallbacks) receives only the rule, confidence, formatted facts and the template draft, with the subject replaced by a placeholder. Names, merchants, descriptions, account names and ids are never sent. Output with any number not found in the facts, a refusal, or malformed output falls back to the template. AI text is labelled "Worded by AI".
- Essential spending is never described as something to cut; no template calls spending wasteful (unit-tested).
- Findings are stored once per rule, subject and period. Dismissed findings stay dismissed; "I still use this" suppresses a subscription question for 90 days.
- The engine re-runs only when transactions, budgets, categories, accounts, profile, AI consent or the date change (a cheap fingerprint), so repeated dashboard views do not recompute.

## Not yet tested

- Real Claude API calls (needs an API key). Quality of AI wording has not been reviewed.
- Scheduled runs without the user opening the app, and email/push delivery of insights (Phase 7).

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Merchant matching uses the description text only; differently worded descriptions for the same merchant are not grouped | Low | Add merchant field or user merge in a later phase |
| Thresholds are fixed, not yet user-tunable | Low | Revisit after feedback |
| Recurring schedules can be stopped but not edited | Low | Carried from Phase 3 |
