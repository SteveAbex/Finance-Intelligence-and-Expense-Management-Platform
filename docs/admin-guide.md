# Administrator guide

The admin area is at `/admin`. It is for running the platform, not for looking at people's money: platform figures carry no financial amounts, behaviour figures are anonymous, and an individual's figures are visible only when that person grants access.

## 1. Roles

| Role | Can open | Typical holder |
| --- | --- | --- |
| Support advisor | Advisory reviews (people who granted access) | Customer support, financial coaches |
| Platform admin | Platform, Spending patterns, Recommendations | Product and operations |
| Super admin | Everything, plus Staff and Audit log | One or two founders or security leads |

Rules enforced in the database, not only in the app:

- Every staff member must have **two-step verification**; without it, `/admin` sends them to set it up and no admin data is returned.
- Every admin view and action is written to the **audit log**, which cannot be edited or deleted (even by a super admin).
- Staff never see passwords, bank logins or payment details; the app never stores them.

### Adding the first super admin

The person signs up in the app, completes onboarding and turns on two-step verification. Then, from a machine with the project's secret key:

```bash
NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SECRET_KEY=... node scripts/grant-staff-role.mjs person@company.com super_admin
```

After that, super admins manage staff in **Admin > Staff** (give, change or remove a role by email). Changes are audited.

## 2. Platform (platform admin)

Choose a period. You see: registered and new users, active users (daily, weekly and monthly), retention by sign-up cohort, engagement (transactions recorded, budgets and goals in use), notification delivery (sent, skipped, failed), system errors by route, feature use by area, and financial support counts (people who may benefit from support, people currently sharing a review). No money amounts appear here.

Use it to spot onboarding drop-off, failing notification channels and error spikes after a release.

## 3. Spending patterns (platform admin)

Anonymous patterns from people who agreed to anonymous statistics: spending mix by category, share of budgets exceeded, savings rate trend, goal completion and the most common leakage types. Filter by period, country, currency, user group (employment status or income pattern) and account type.

**Any group with fewer than 20 people is hidden**, and the screen says so. This is enforced in the database, so narrowing filters can never reveal an individual. Do not try to re-identify people by combining exports or screenshots; it breaks the privacy notice and the NDPA.

## 4. Recommendations (platform admin)

Suggested platform-wide actions (education campaigns, feature nudges) generated from the Spending patterns figures, each with the evidence that triggered it: for example, "38% of people exceed a budget most months" or "irregular earners save 6 points less". They are prompts for the team, not messages sent to users. Nothing is sent automatically.

## 5. Financial reviews (support advisor)

A person can share their figures from Settings > Financial review for 7 to 30 days, choosing either the report only or the report with transactions, and a purpose (budgeting, savings, debt or a general review).

1. **Admin > Advisory reviews** lists active grants only; expired or stopped grants disappear.
2. Open a review to see the person's quarterly assessment, budget status and insights, and transactions if they shared them (up to 186 days, 500 rows at a time).
3. Write advice in the note box and choose **Send to the person**; they see it in the app.

Every opening, page of transactions and note is audited and listed for the person. The person can stop sharing at any moment, and your access ends on the next page load. Do not copy figures out of the app; give advice through notes.

## 6. Audit log (super admin)

Filter by action prefix (for example `admin.`, `advisor.`, `staff.`) and page back through time. Entries show who, what, when and the target, with no financial details. Review it at least monthly, and immediately after any suspected incident.

## 7. Incidents and data requests

- **Suspected breach:** sign out affected staff, remove their roles, check the audit log, rotate secrets (see the deployment guide), and notify the Nigeria Data Protection Commission within 72 hours where required, and the affected people where there is high risk.
- **Access and deletion requests:** people download and delete their own data in Settings > Privacy and data. If someone cannot, verify their identity before acting, and record the request.
- **Errors:** the Platform page shows errors by route and name only. Use Vercel logs for detail; never paste user data into tickets.

## 8. Good practice

- Keep super admins to one or two people; give the lowest role that does the job.
- Remove roles the day someone leaves.
- Staff accounts must not be shared.
- Advisors give general guidance about budgeting and saving; the app does not provide regulated investment advice.
