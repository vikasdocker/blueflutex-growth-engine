# BlueFluteX Organic Growth Engine

Production-ready, zero-software-budget centralized SEO automation platform for BlueFluteX websites (Plainly, CalcSpace, Compressed).

## What this is
A centralized SEO management platform on Cloudflare Workers + D1 (SQLite) with a React/Vite administration dashboard. Manages multiple websites independently, tracks keywords, content, technical SEO audits, analytics snapshots, and automation jobs.

## Phase status
Phase 1 (Discovery & Planning): complete.
Phase 2 (Production Foundation): this repository.

## Repository structure
```
blueflutex-growth-engine/
├── wrangler.toml                 # Cloudflare Workers config + D1 binding + static assets
├── package.json                  # Root workspace scripts
├── migrations/
│   └── 0001_initial_schema.sql   # Versioned D1 migration (v1), 14 tables
├── .github/workflows/ci.yml      # GitHub Actions CI
├── docs/
│   ├── ARCHITECTURE.md
│   ├── SECURITY.md
│   ├── DEPLOYMENT.md
│   └── ENVIRONMENT_VARIABLES.md
├── packages/
│   ├── shared/                   # TS types + Zod validation schemas
│   ├── api/                      # Hono Worker backend (auth + REST APIs)
│   │   ├── src/index.ts          # Worker entrypoint
│   │   ├── src/types.ts          # Cloudflare bindings
│   │   ├── src/middleware/       # auth, validate, activity logging
│   │   └── src/routes/           # health, auth, websites, integrations, keywords, clusters, content-ideas, content-documents, content-versions, seo-audits, analytics, automation-jobs, automation-runs, activity
│   └── frontend/                 # React + Vite dashboard
│       ├── src/main.tsx
│       ├── src/App.tsx           # Router (login + protected dashboard)
│       ├── src/components/       # Layout + UI components
│       ├── src/pages/            # 8 dashboard modules + Login
│       └── src/lib/              # API client + auth helpers
└── tests/
```

## Dashboard modules
A. Overview — websites count, impressions, clicks, CTR, avg position, indexed pages
B. Website Manager — add/edit/disable websites, sitemap & GSC config
C. Keyword Management — keyword records, intent, clusters, source, status
D. Content Management — ideas, drafts, editorial status, SEO title/description
E. Technical SEO — audit findings (severity graded)
F. Analytics — GSC/GA4/Bing integration status, historical snapshots
G. Automation Center — scheduled jobs, run history, enable/disable, manual run
H. Settings — API connections, credential setup, security notes

## Local setup
```bash
npm install -g wrangler@latest   # if not already installed
npm ci
npm run typecheck
npm test
npm run lint
npm run dev                      # Worker on :8787; frontend proxied on :5173
```

## Cloudflare resources required
- 1 Workers script (`blueflutex-growth-engine`)
- 1 D1 database (`blueflutex-growth-engine`) with migration v1
- Workers Static Assets for the dashboard
- Custom domain route `seo.blueflutex.in` on zone `blueflutex.in` (production)
- Cloudflare secrets: SESSION_SECRET (required); AI_API_KEY, GITHUB_TOKEN (optional)

## GitHub configuration required
- Repository: `blueflutex-growth-engine`
- GitHub Actions enabled
- Repo secrets for production deploy: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`

## Remaining integration requirements
- GSC / GA4 / Bing Webmaster property access (credentials not yet held)
- AI provider API key (free tier) — not assumed available
- Website repository URLs (to be provided) — GitHub integration prepared, not wired

## Security
No plaintext passwords or OAuth tokens in source. Credentials via Cloudflare secrets only. Draft-first publishing; no auto-push to production branches. See docs/SECURITY.md.

