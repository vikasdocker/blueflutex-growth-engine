# PROJECT_STATUS.md

## Snapshot (inspected 2026-12-08)
- **Production**: https://seo.blueflutex.in (Cloudflare Worker + Static Assets + D1) — `/health` returns `{"status":"ok","database":"ok"}`.
- **Repo**: https://github.com/vikasdocker/blueflutex-growth-engine (`main`, latest pushed `60571b9`).
- **Stack (preserved)**: TypeScript (strict), React+Vite frontend, Hono Worker API, Cloudflare D1 (SQLite), Wrangler, GitHub Actions.

## Implemented (working / verified)
- **Dashboard/UI**: light premium shell (single sidebar, header, content), routes `/ /websites /keywords /content /tech-seo /analytics /automation /settings` + `/overview` redirect; active nav via React Router `NavLink`; mobile drawer nav; loading/error/empty states on pages; lazy-loaded page chunks.
- **SPA routing**: Worker SPA fallback serves app for non-API routes (direct refresh on `/keywords` etc. returns 200 HTML).
- **Auth**: session-cookie auth (`/auth/register|login|logout|me`), scrypt-less SHA256(salt+pw) hash stored, session token hashed in DB, HttpOnly/SameSite cookie, role guard (`admin/editor/viewer`), first-user-admin rule; username-login support (`blueflutex` maps to `blueflutex@blueflutex.in`).
- **Admin seeded (prod D1)**: `blueflutex@blueflutex.in` (admin) and existing `support@blueflutex.in` (admin). (Password was set per user request; rotate after handoff.)
- **DB (D1, migration v1)**: `users,sessions,websites,integrations,keyword_clusters,keywords,content_ideas,content_documents,content_versions,seo_audits,seo_issues,analytics_snapshots,automation_jobs,automation_runs,activity_logs` (FKs/indexes/uniques/checks/timestamps). Remote migration applied.
- **API CRUD (validated, paginated)**: websites, integrations, keywords, clusters, content-ideas, content-documents, content-versions, seo-audits, seo-issues, analytics snapshots, automation-jobs, automation-runs, activity logs; `/health`.
- **Security baseline**: Zod validation, env-driven CORS, origin/CSRF guard for cookie-auth mutating requests, in-isolate rate limit (needs CF WAF/rate-limit for prod hardening), secure headers, no secrets committed.
- **CI/CD**: GitHub Actions workflow (typecheck+test+build; deploy on main with Cloudflare secrets). Wrangler config for D1+assets+custom domain.

## Partially implemented / scaffolding
- **Integrations**: integration records/status only (GSC/GA4/Bing/GitHub) — no real OAuth/sync.
- **Analytics/SEO/Keywords/Content/Automation**: data models + CRUD/UI surfaces; no real crawl, no real keyword research, no AI generation, no publisher, no real job runner/scheduler execution beyond records.
- **Settings**: displays integration status; no credential/OAuth flows.

## Missing (Phases 4-12 / master scope)
- Real multi-website crawler + technical SEO engine (robots/sitemap crawl, extraction, issue detection, scoring, history) — not built.
- Real keyword research engine (GSC/Bing/Trends/autocomplete evidence, clustering/cannibalization) — not built.
- Competitor/content-gap analysis — not built.
- AI agent pipeline (strategist/analyst/writer/editor/fact-check/quality/manager) + provider config + local-model support — not built.
- On-page optimization engine + before/after/rollback — not built.
- GitHub publishing workflow (PR/branch/build/verify) — not built.
- Real GSC/GA4/Bing API ingestion & reporting — not built.
- Organic distribution (platform drafts/APIs/UTM tracking) — not built.
- Autonomous growth scheduler/orchestrator with idempotent jobs/queues/timeouts — not built.
- DB extensions for competitors/opportunities/reports/agent runs/publishing records/permissions granularity + new migrations.
- Full test suite (integration/e2e/Playwright), lint hardening beyond echo, accessibility/security audits.

## Current bugs / risks
- **Reported UI issues (duplicate sidebar / blank content / nav mismatch)**: code shows fixes present (single Layout in App, NavLink active state, SPA fallback). Cannot visually confirm with browser in this env; needs live browser verification.
- Login was previously broken by `/api` prefixing `/auth/*` (fixed in deployed build); confirm on prod.
- Rate limiting is in-isolate only (not durable) — add Cloudflare WAF/Rate Limiting.
- No automated D1 migration step in CI; schema changes require manual `wrangler d1 migrations apply --remote`.
- Password provided in chat should be rotated; secrets never committed.

## Integration / deployment status
- Cloudflare: deployed, custom domain active, D1 bound, SESSION_SECRET set. CI deploy configured (needs green Actions confirmation).
- GitHub: repo pushed. Branch protection not configured.
- GSC/GA4/Bing/GitHub OAuth/AI providers: **not connected** (no credentials configured).

## Next (by priority)
1. Verify/fix Phase 3 dashboard rendering on prod (browser/Playwright) incl. direct-refresh + nav active state.
2. Phase 4 crawler/technical SEO engine (real, rate-limited, stored audits).
3. Phase 5 keyword research (evidence-based only) + Phase 6 competitor gap.
4. Phases 7-12 incrementally with migrations/tests/docs per phase; no fake data, no unverified prod actions.
