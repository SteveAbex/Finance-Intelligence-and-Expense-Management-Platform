# Finance Intelligence (working name)

AI-powered personal finance intelligence and expense management platform. Multi-tenant PWA built with Next.js, TypeScript, Tailwind CSS and Supabase.

Design: see the Phase 1 design doc (requirements, data model, architecture).

Documentation:
- [Deployment guide](docs/deployment.md)
- [API documentation](docs/api.md)
- [User guide](docs/user-guide.md)
- [Administrator guide](docs/admin-guide.md)
- [Final QA and security verification report](docs/qa/final-report.md); per-phase reports in `docs/qa/`

## Run locally

Requirements: Node 22+, Docker.

```bash
npm install
npx supabase start            # local Postgres, Auth and Mailpit (http://127.0.0.1:54324)
cp .env.example .env.local    # fill with the keys printed by `supabase start`
npm run dev                   # http://127.0.0.1:3000
```

## Tests

```bash
npm run typecheck && npm run lint
npm test                      # unit tests (Vitest)
npx supabase test db          # database and RLS tests (pgTAP)
npm run build && npm run e2e  # end-to-end (Playwright; set CHROME_PATH if Chrome is elsewhere)
```

## Deploying

See [docs/deployment.md](docs/deployment.md).
