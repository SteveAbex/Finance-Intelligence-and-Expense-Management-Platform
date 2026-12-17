# Phase 2 QA: authentication, onboarding and customisation

Date: 2026-12-17. Environment: local Supabase CLI stack (Postgres 17, GoTrue, Mailpit) in Docker, Next.js 16.5.3 production build, Google Chrome for Testing 158 via Playwright.

| Test area | Status | Evidence |
| --- | --- | --- |
| Type check (`tsc --noEmit`) | Pass | 0 errors |
| Lint (`eslint .`) | Pass | 0 errors, 0 warnings |
| Production build (`next build`) | Pass | 21 routes compiled |
| Unit tests (Vitest) | Pass | 40 of 40: money parsing and formatting, redirect safety, password rules, time zones, onboarding payload |
| Database tests (pgTAP) | Pass | 47 of 47: provisioning, RLS isolation on every table, staff have no access, MFA step-up, audit, deletion |
| End-to-end, desktop 1440×900 | Pass | 16 of 16: sign-up, email confirmation, onboarding, categories, accounts, profile, notifications, MFA, password reset, cross-user isolation, export, account deletion |
| Responsive: laptop, tablet, Android phone, iPhone-sized viewport | Pass | 8 of 8: no sideways scrolling on 11 pages, 44 px touch targets, navigation works |

## Not yet tested (to be covered in later phases)

- Real iPhone Safari and WebKit: only an iPhone-sized viewport in Chromium was tested (WebKit cannot be downloaded in this environment). Phase 10.
- Hosted Supabase and Vercel: everything ran locally; production email delivery (Resend SMTP) not tested until accounts exist.
- Rate limiting is Supabase Auth's built-in limits only; app-level limits are Phase 9.

## Known issues

| Issue | Severity | Plan |
| --- | --- | --- |
| Supabase client logs a "getSession could be insecure" warning from `mfa.getAuthenticatorAssuranceLevel()` | Low (log noise; identity is verified with `getClaims()`) | Revisit when the library adds a claims-based AAL helper |
| Terms and privacy pages are drafts | Medium before launch | Legal review (decision 10) |
