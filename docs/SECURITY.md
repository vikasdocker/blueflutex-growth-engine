# Security — BlueFluteX Growth Engine

## Authentication & sessions
- Session-based auth (no JWT in localStorage).
- Session cookie: HttpOnly, Secure (HTTPS), SameSite=Lax, 7-day max-age.
- Session tokens hashed with SHA-256 before storage; raw token never written to DB.
- Passwords stored as salted hashes — never plaintext.
- Role-based authorization: admin, editor, viewer. Protected routes enforce auth.

## Secret isolation
- No credentials in source control.
- SESSION_SECRET, AI_API_KEY, GITHUB_TOKEN, CLOUDFLARE_API_TOKEN supplied via Cloudflare secrets (`wrangler secret put`) or GitHub Actions secrets.
- No `.env` files committed. Credentials never returned in API responses or logged.

## Input validation
- All request bodies validated with Zod schemas before reaching DB logic.
- UUID path params validated against a strict regex.
- Content fields length-bounded (titles 255, descriptions 320, URLs 1000).

## CSRF & rate limiting
- Cookie-based auth with SameSite=Lax mitigates cross-site POST. Add explicit CSRF tokens before enabling state-changing write flows at production scale.
- No per-IP rate limiter yet; add Cloudflare rate-limiting rules in front of `/auth/login` before production.

## Publishing safeguards
- `publishing_method` defaults to `manual`; no auto-push to production branches.
- GitHub integration uses minimum required permissions; no `contents:write` to main by default.
- Content `status` must be `published` before a publish URL is recorded.

## Audit logging
- `activity_logs` table records actor, action, target, metadata (duration, status) per request.
- No secrets or request bodies are logged.

## Not implemented (Phase 2 foundation)
- OAuth provider flows (GSC/GA4/Bing/GitHub) — connection UI shows disconnected status.
- AI provider invocation — interface is extensible; no provider called until configured and authorized.
