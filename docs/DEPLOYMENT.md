# Deployment — BlueFluteX Growth Engine

## Prerequisites
- wrangler installed: `npm install -g wrangler@latest`
- Cloudflare account with Workers + D1 enabled
- Domain `blueflutex.in` zone added to Cloudflare (for `seo.blueflutex.in`)

## Step 1 — Create D1 database
```bash
wrangler d1 create blueflutex-growth-engine
```
Copy the returned `database_id` into `wrangler.toml` under `[d1_databases]`.

## Step 2 — Apply migrations (local first)
```bash
wrangler d1 migrations apply blueflutex-growth-engine --local
# Remote production (only after credentials/domain verified):
# wrangler d1 migrations apply blueflutex-growth-engine --remote
```

## Step 3 — Set secrets
```bash
wrangler secret put SESSION_SECRET   # value: openssl rand -hex 32
# Optional — only when AI provider is authorized:
# wrangler secret put AI_API_KEY
# wrangler secret put GITHUB_TOKEN
```

## Step 4 — Develop locally
```bash
npm ci
npm run dev          # Worker on :8787, frontend proxied
# Frontend dev server (optional): cd packages/frontend && npm run dev
```

## Step 5 — Build
```bash
npm run build:frontend   # Vite build → packages/frontend/dist
wrangler deploy --dry-run   # verify
```

## Step 6 — Deploy production
```bash
wrangler deploy
```
Map `seo.blueflutex.in/*` to the program in the Cloudflare dashboard or via `wrangler.toml` routes.

## Environment separation
- Development: `wrangler dev` with local D1 (`--local`), `ENVIRONMENT=development`.
- Production: `wrangler deploy` with remote D1, `ENVIRONMENT=production` (Secure cookie flag).

## Rollback
- D1: migrations are additive; to rollback v1, drop/recreate the database or run targeted `DROP TABLE` statements.
- Worker: `wrangler rollback` (if enabled) or redeploy previous compatible version.

## Do not
- Do not deploy to production without explicit approval.
- Do not modify the three existing production websites (Plainly, CalcSpace, Compressed).
- Do not commit `.env` or secrets.
