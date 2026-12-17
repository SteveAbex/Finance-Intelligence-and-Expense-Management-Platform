# Phase 3 QA: transactions, ledger, import and export

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17, GoTrue, Storage, Mailpit) in Docker, Next.js 16.5.3 production build, Google Chrome for Testing 158 via Playwright.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check (`tsc --noEmit`) | Pass | 0 errors |
| Lint (`eslint src e2e`) | Pass | 0 errors, 0 warnings |
| Production build (`next build`) | Pass | 27 routes compiled |
| Unit tests (Vitest) | Pass | 84 of 84 (44 new): transaction builder and FX base amounts, period metrics (transfers excluded from income and spending), recurrence dates, statement date/amount parsing, column guessing, CSV formula-injection protection, receipt file sniffing |
| Database tests (pgTAP) | Pass | 77 of 77 (30 new): per-kind wallet rules, same-currency amounts, debt principal/interest split, category fit, workspace isolation, balances view, recurring posting with month-end dates, base-currency lock |
| End-to-end, desktop 1440×900 | Pass | 14 of 14 new: add expense and see balance, validation keeps input, income and savings contribution balances, duplicate confirmation, edit/delete/undo, search and filters (including filter-syntax characters), USD expense with entered rate (15.49 × 1,550 = ₦24,009.50), monthly recurring posted once, receipt upload/open and disguised-file rejection, cross-user isolation (404 on transaction and receipt), CSV import with debit/credit columns and re-import duplicate skip and undo, Excel import with real date and number cells, CSV and Excel export with formula neutralised and audit entry |
| End-to-end, Phase 2 regression | Pass | 16 of 16 |
| Responsive: laptop, tablet, Android phone, iPhone-sized viewport | Pass | 8 of 8, now including the transactions list, add and import pages |

Total end-to-end: 38 of 38 passed.

## Behaviour notes

- Transfers, savings contributions, investments, loan drawdowns and debt repayments move money between accounts and are never counted as income or spending. Only the interest part of a debt repayment is a cost.
- Each transaction keeps the original amount and currency, the amount each account moved by, and a base-currency value fixed at entry time with the rate and its source (same currency, from account amounts, entered rate or daily table).
- Duplicate check: same date, account, type, amount and description. Manual entry asks for confirmation; imports skip one existing match per incoming row, so two genuine identical charges on one statement are both kept.
- Recurring transactions are posted when the app is opened (list and home pages) and will also be posted by the daily scheduler in Phase 7. Each occurrence is posted once (verified by reloading).
- Receipts: JPEG, PNG, WebP or PDF up to 10 MB, checked by file signature (not by name or browser type), stored in a private bucket under the workspace folder, opened through a 60-second signed link after an access check.
- Import files are parsed in the browser (up to 5 MB, 2,000 rows); the server re-validates every row with the same rules as manual entry and inserts them in one statement, so an import is all-or-nothing. Imports can be undone.

## Not yet tested (to be covered in later phases)

- Daily FX rate feed: the table and lookup are tested with entered rates; the scheduled fetch needs the FX API key (Phase 7 jobs).
- Older Excel `.xls` files are not supported (users are asked to save as `.xlsx` or CSV).
- Offline entry and sync (client mutation id column exists): Phase 10.
- Real iPhone Safari and WebKit, hosted Supabase and Vercel: unchanged from Phase 2.

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Editing one occurrence of a recurring transaction does not change future copies; the schedule can only be stopped, not edited | Low | Add schedule editing with budgets in Phase 5 |
| A failed import leaves an empty import record (0 imported) | Low | Records are only visible to the user's own workspace; clean-up job in Phase 7 |
| Search uses simple contains matching on description and notes | Low | Full-text index already exists; switch when search needs ranking |
