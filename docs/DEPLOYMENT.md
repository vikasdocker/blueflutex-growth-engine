# Deployment

## Production (Cloudflare Workers + Static Assets + D1)
- Worker name: `blueflutex-growth-engine`
- Custom domain: `https://seo.blueflutex.in`
- D1 database: `blueflutex-growth-engine-db` (id configured in `wrangler.toml`)

### Manual deploy (local)
```bash
npm ci
npm run typecheck
npm test
npm run build:frontend
npx wrangler d1 migrations apply blueflutex-growth-engine-db --remote
npx wrangler deploy
```

### Required Cloudflare secrets/vars
- Secret: `SESSION_SECRET` (`npx wrangler secret put SESSION_SECRET`)
- Vars (wrangler.toml / dashboard): `ENVIRONMENT`, `APP_ORIGIN`, `CORS_ORIGIN`

### GitHub Actions CI/CD
Workflow: `.github/workflows/ci.yml`
- On PR/push: typecheck + test + frontend build.
- On push to `main`: deploys via `cloudflare/wrangler-action@v3` after checks pass.

Add these GitHub repository secrets (Settings → Secrets and variables → Actions):
- `CLOUDFLARE_API_TOKEN` — Cloudflare API token with Workers/D1/Zone permissions for this account.
- `CLOUDFLARE_ACCOUNT_ID` — `1349c167be979a2469cda28f0eda2965`

Notes:
- Never commit `.dev.vars` / real secrets.
- `wrangler d1 migrations apply ... --remote` is intentionally manual for schema changes (run before/with deploy when migrations change).
- Production deploys should go through reviewed `main` merges.
