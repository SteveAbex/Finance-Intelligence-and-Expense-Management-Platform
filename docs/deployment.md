# Deployment guide

This guide takes the app from the repository to a live site on Supabase (database, sign-in, file storage, live updates) and Vercel (web app and scheduled job). Steps that need an account or a key are marked **Account**.

## 1. What you need

| Item | Used for | Notes |
| --- | --- | --- |
| **Account** Supabase project (Pro plan recommended) | Database, Auth, Storage, Realtime | Pro gives daily backups and point-in-time recovery option; pick the region closest to your users |
| **Account** Vercel project (Pro plan recommended) | Hosting, HTTPS, scheduled job | Hobby runs scheduled jobs only once a day; the job is designed for every 5 minutes |
| **Account** Resend + a verified sending domain | Notification email and Supabase Auth email (SMTP) | Add the DNS records Resend gives you (SPF, DKIM) |
| **Key** Anthropic API key (optional) | AI wording of insights | Without it, insights use fixed wording. Default model `claude-opus-5-5` |
| **Key** Open Exchange Rates app ID (optional) | Daily exchange rates | Without it, cross-currency entries ask the person for a rate unless one was stored in the last 7 days |
| **Key** VAPID key pair | Web Push | `npx web-push generate-vapid-keys` |
| **Secret** CRON_SECRET | Protects the scheduled job | At least 32 random characters: `openssl rand -base64 32` |
| Product name and domain | App name, email sender, links | The working name is "Finance Intelligence" |

## 2. Database (Supabase)

```bash
npx supabase login
npx supabase link --project-ref <project-ref>
npx supabase db push          # applies every file in supabase/migrations, in order
```

Then, in the Supabase dashboard:

1. **Authentication > Sign In / Providers > Email**: confirm email on; secure password change on; minimum password length 10 with lower, upper and digits (matches `supabase/config.jsonc`).
2. **Authentication > Multi-factor**: enable TOTP (app authenticator).
3. **Authentication > URL configuration**: Site URL `https://<your-domain>`; redirect URLs `https://<your-domain>/**`.
4. **Authentication > Emails > Templates**: paste the files in `supabase/templates/` (confirmation, recovery, email change, MFA enrolled, password changed).
5. **Authentication > Emails > SMTP**: Resend SMTP (`smtp.resend.com`, port 465, user `resend`, password = Resend API key), sender = your verified address.
6. **Authentication > Rate limits**: raise "emails sent per hour" from the default to suit expected sign-ups (for example 100).
7. **Database > Backups**: confirm daily backups; turn on point-in-time recovery if the plan allows.
8. **Storage**: the `receipts` bucket is created by the migrations as private; confirm it is not public.
9. Run the database tests against a staging copy, never production: `npx supabase test db --linked`.

Create the first super admin after you have signed up in the live app and turned on two-step verification:

```bash
NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/grant-staff-role.mjs you@your-domain super_admin
```

## 3. Web app (Vercel)

1. Import the GitHub repository in Vercel (framework preset: Next.js). Node 22.
2. Set the environment variables below for Production (and Preview if you use a staging Supabase project).
3. Deploy. `vercel.json` registers the scheduled job (`/api/cron/notifications`, every 5 minutes).
4. Add your domain in Vercel; HTTPS is automatic. The app sends HSTS, so serve it over HTTPS only.

| Variable | Value | Exposed to browser |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project URL | Yes |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key | Yes |
| `SUPABASE_SECRET_KEY` | Secret key | No |
| `NEXT_PUBLIC_SITE_URL`, `APP_URL` | `https://<your-domain>` | Site URL yes |
| `CRON_SECRET` | Random secret | No |
| `RESEND_API_KEY`, `EMAIL_FROM` | Resend key; `Name <notifications@your-domain>` | No |
| `VAPID_PUBLIC_KEY`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | From `web-push generate-vapid-keys`; subject `mailto:` address | Public key yes |
| `ANTHROPIC_API_KEY`, `AI_INSIGHTS_MODEL` | Optional | No |
| `FX_API_KEY` | Optional, Open Exchange Rates app ID | No |

Leave `MAILPIT_URL` unset in production.

## 4. After the first deploy: smoke test

1. Sign up with a real address; confirm the email arrives from your domain and the link works.
2. Complete onboarding; turn on two-step verification; sign out and in again.
3. Add an expense, an income and a transfer; check the dashboard and that a second signed-in device updates live.
4. Install the app on an Android phone (Chrome "Install app") and on an iPhone (Safari Share > Add to Home Screen). Turn on push in Settings > Notifications and check a test alert arrives. On iPhone, push works only from the installed app (iOS 16.4+).
5. Put the phone in airplane mode, open the app, record an entry offline, reconnect, and check it appears once.
6. In Vercel > Cron Jobs, check the job runs every 5 minutes and returns 200. With `FX_API_KEY` set, check `fx_rates` has today's rows.
7. Download the quarterly report (PDF and Excel) and the full data export.
8. Sign in as the super admin; open `/admin`, then the audit log, and check your own visit is recorded.

## 5. Before launch (not code)

- **Legal review** of the privacy notice and terms under the Nigeria Data Protection Act 2023, including where data is hosted (transfers outside Nigeria), the data protection officer contact, and registration with the NDPC if the platform reaches the threshold for data controllers of major importance.
- Add the data protection officer contact in `src/app/privacy/page.tsx` (marked "to be added before launch"). Add Open Exchange Rates to the processor list there if you set `FX_API_KEY` (it receives no personal data).
- Confirm Supabase encryption at rest and backups for your plan (see the final QA report).
- Decide who holds the super admin role and keep that list short; every admin needs two-step verification.

## 6. Operations

- **Migrations**: add a new file in `supabase/migrations`, test locally (`npx supabase db reset && npx supabase test db`), then `npx supabase db push`.
- **Errors**: server errors appear in `/admin` (Errors) and in Vercel logs. They hold the route and error name only, never request data.
- **Retention**: the scheduled job deletes old activity and delivery logs (13 months), errors (90 days), rate-limit windows (2 days) and ended advisory grants (2 years).
- **Rollback**: Vercel "Promote" an earlier deployment; database changes need a forward migration (or restore from backup).
- **Rotating secrets**: change the value in Vercel and redeploy. Rotating `SUPABASE_SECRET_KEY` also changes the keyed hashes used for rate limits, which simply resets the counters.
