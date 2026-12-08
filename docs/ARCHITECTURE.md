# Architecture — BlueFluteX Growth Engine

## High level
```
┌─────────────────────────────────────────────────────────────┐
│         GitHub Actions (CI; optional scheduled jobs)        │
└───────────────┬───────────────┬───────────────┬─────────────┘
                │               │               │
        ┌───────▼───────┐ ┌─────▼─────┐ ┌───────▼───────┐
        │ Plainly       │ │ CalcSpace│ │ Compressed    │
        │ (website cfg) │ │  (job)   │ │ (website cfg) │
        └───────┬───────┘ └─────┬─────┘ └───────┬───────┘
                │               │               │
        ┌───────▼────────────────────────────────▼───────┐
│              Cloudflare Worker (Hono API)              │
│  • auth (sessions, secure cookies)                     │
│  • websites / integrations / keywords / content        │
│  • tech SEO audits / analytics / automation jobs       │
│  • activity audit log                                  │
└───────┬───────────────────────────────────────────────┘
        │
        ▼
┌─────────────────────┐
│  Cloudflare D1      │
│  (SQLite, v1 mig.)  │
└─────────────────────┘
Frontend: React + Vite → Workers Static Assets → served on same Worker domain
```

## Design principles
- Multi-site: independent `websites` rows with per-site config (domain, sitemap, GSC property, publishing method).
- Zero software budget: Cloudflare free tier, D1, Workers, Static Assets, GitHub Actions.
- No secrets in source: `wrangler secret put` for SESSION_SECRET, AI keys, tokens.
- Draft-first publishing: no auto-push to production branches.
- Zero dummy data: disconnected services show real "disconnected" status.

## Tech stack
TypeScript (strict), React 18, Vite, Hono, Zod, Wrangler, D1, Vitest.
Passwords: salted SHA-256 (Web Crypto); replace with bcrypt/argon2 in production.
Session tokens: SHA-256 hashed, HttpOnly + Secure + SameSite=Lax cookies.

## Directory responsibilities
- `packages/shared`: types + validation (imported by api & frontend).
- `packages/api`: Worker entrypoint, middleware, route handlers.
- `packages/frontend`: dashboard SPA (8 modules + login).
- `migrations/`: versioned D1 SQL (additive; rollback via targeted DROP statements).

## Free-tier limits considered
- Workers: 100,000 requests/day free — ample for dashboard + light automation.
- D1: 5 GB storage, 1,000,000 reads/day free — ample for 3 sites.
- GitHub Actions: 2,000 min/month (public) — typecheck/lint/test only in CI.
