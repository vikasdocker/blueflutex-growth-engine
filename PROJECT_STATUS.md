# PROJECT_STATUS.md

## Snapshot (updated 2026-12-09)
- **Production**: https://seo.blueflutex.in (Cloudflare Worker + Static Assets + D1) — `/health` OK.
- **Repo**: https://github.com/vikasdocker/blueflutex-growth-engine (`main`, latest `0772af6`).
- **Stack (preserved)**: TypeScript (strict), React+Vite, Hono on Cloudflare Workers, D1 (SQLite), Wrangler, GitHub Actions.

## Completed / working
- **Phase 1-2 foundation**: monorepo, D1 schema/migration v1 (users/sessions/websites/integrations/keyword_clusters/keywords/content_ideas/content_documents/content_versions/seo_audits/seo_issues/analytics_snapshots/automation_jobs/automation_runs/activity_logs), CI, Cloudflare deploy.
- **Dashboard (Phase 3 fixes applied)**: single layout shell (no duplicate sidebar), React Router `NavLink` active state matches URL, SPA fallback for direct refresh/deep links, mobile drawer nav, loading/empty/error states, lazy-loaded routes. Routes: `/`, `/websites`, `/keywords`, `/content`, `/tech-seo`, `/analytics`, `/automation`, `/settings` (`/overview` redirect).
- **Auth/security baseline**: session cookie auth (HttpOnly/SameSite), hashed session tokens, salted password hashes, admin/editor/viewer roles, admin-only user management in Settings, origin/CSRF guard for cookie mutations, in-isolate rate limit, Zod validation, secure headers, secrets in Cloudflare secrets (not committed).
- **Managed websites (configured in prod D1)**: Plainly (`https://plainly.blueflutex.in`), CalcSpace (`https://calcspace.blueflutex.in`, repo linked), Compressed (`https://compressed-4jp.pages.dev`) — independent records/sitemaps.
- **Google integration (real, OAuth)**: admin Google OAuth connect flow; encrypted refresh token stored server-side; GSC + GA4 sync endpoint (`POST /api/sync/google`) pulls real data into `analytics_snapshots`; integration status/last_sync_at/last_error/matched site URL recorded. 
- **Live sync status (verified 2026-12-09)**: GSC connected+synced for all 3 sites (CalcSpace 13 rows, Compressed 10 rows, Plainly 0 rows returned by API; no fake data). GA4 connected+synced for all 3 sites (API enabled; 0 rows returned for selected window). Manual “Run Google sync now” in Settings/Analytics.

## Partially implemented
- **Analytics (Phase 10 partial)**: GSC/GA4 real pull+storage+status done; no Bing integration; no query/page/country/device breakdown UI; no trends/charts; no scheduled auto-sync job yet.
- **SEO/Keywords/Content/Automation**: CRUD + UI surfaces exist; no real crawler, keyword research, AI generation, publishing, or job execution engine.
- **Integrations**: GSC/GA4 OAuth working; GitHub/Bing not connected. Plainly/Compressed repo URLs not configured; CalcSpace repo configured.

## Missing / pending (by master prompt)
- **Phase 3 residual verification**: automated Playwright browser tests (desktop/tablet/mobile) not added; manual/DOM smoke checks done.
- **Phase 4**: real multi-site crawler + technical SEO engine (robots/sitemap crawl, extraction, issue detection, scoring, history) — NOT BUILT.
- **Phase 5**: evidence-based keyword research (GSC/Bing/Trends/autocomplete, clustering/cannibalization) — NOT BUILT.
- **Phase 6**: competitor/content-gap analysis — NOT BUILT.
- **Phase 7**: AI agent content pipeline (configurable/local provider; no fake output) — NOT BUILT.
- **Phase 8**: on-page optimization + before/after/rollback — NOT BUILT.
- **Phase 9**: GitHub PR publishing workflow (safe, approval default) — NOT BUILT.
- **Phase 10 remaining**: Bing, richer GSC/GA4 dimensions, trends/reports, scheduled sync.
- **Phase 11**: compliant distribution drafts/calendar/UTM — NOT BUILT.
- **Phase 12**: autonomous scheduled growth engine (idempotent jobs/queues/timeouts/scoring) — NOT BUILT.
- **DB/reliability**: migrations for new entities (crawl runs/pages/issues details, keyword evidence, competitors, reports, agent runs, publishing records) needed as features land.
- **Tests/quality**: limited tests (7 API + 1 frontend); no Playwright/e2e/integration suite; lint is placeholder.

## Known risks / tech debt
- Rate limit is in-isolate only (use Cloudflare WAF/rate limiting for production hardening).
- No automatic D1 migration in CI (manual `wrangler d1 migrations apply --remote`).
- OAuth token stored encrypted in integration config rows (works, but dedicated secrets/table would be cleaner).
- Admin password was shared in chat earlier; rotation recommended.
- Cloudflare Free plan limits (Worker CPU/subrequests/D1) constrain crawler/sync; jobs must be bounded/chunked.

## Integration status
- **GSC**: connected (OAuth, vikasshu7@gmail.com), real sync working.
- **GA4**: connected, Data API enabled, real sync working (0 rows currently returned by API).
- **Bing**: not connected.
- **GitHub publishing**: not connected.
- **AI provider**: not configured (by design; no fake output).

## Next actions (priority)
1. Phase 4 slice: real bounded crawler (robots+sitemap+page fetch/extract) storing issues/audits per website; UI trigger + results.
2. Add scheduled Google sync automation job (Cloudflare cron/queue-safe, idempotent).
3. Phase 5: import GSC query opportunities into keywords (evidence-based, no invented metrics).
4. Then phases 6-12 incrementally with migrations/tests/docs.
