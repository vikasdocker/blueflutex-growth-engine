# Environment Variables — BlueFluteX Growth Engine

## Cloudflare Worker bindings (wrangler.toml / dashboard)
| Binding | Type | Required | Description |
|---------|------|----------|-------------|
| `DB` | D1 Database | Yes | Primary storage (D1) |

## Cloudflare secrets (`wrangler secret put`)
| Secret | Required | Description |
|--------|----------|-------------|
| `SESSION_SECRET` | Yes | Random string used to derive session signing salt |
| `AI_API_KEY` | No | Free-tier AI provider key — only after user configures/authorizes |
| `GITHUB_TOKEN` | No | GitHub PAT (minimum scopes) — only after repository access granted |

## Frontend Vite env (`.env` — never committed)
| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_API_BASE` | `/api` | Base path for API calls (same-origin in production) |

## Secrets never stored
- Plaintext passwords
- OAuth access/refresh tokens (GSC, GA4, Bing, GitHub)
- API keys in source code or logs

## How to set a secret
```bash
wrangler secret put SESSION_SECRET
```
Then `wrangler deploy` to propagate.
