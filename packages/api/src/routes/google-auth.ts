import { Hono } from "hono";
import { AppEnv } from "../types";
import { authMiddleware, requireRole } from "../middleware/auth";
import { encryptString } from "../lib/crypto";

export const googleAuthRoutes = new Hono<AppEnv>();

const SCOPES = [
  "https://www.googleapis.com/auth/webmasters.readonly",
  "https://www.googleapis.com/auth/analytics.readonly",
];

function getClient(env: AppEnv["Bindings"]) {
  const raw = env.GOOGLE_OAUTH_CLIENT_JSON;
  if (!raw) throw new Error("GOOGLE_OAUTH_CLIENT_JSON not configured");
  const parsed = JSON.parse(raw);
  const cfg = parsed.web || parsed.installed;
  if (!cfg?.client_id || !cfg?.client_secret) throw new Error("Invalid GOOGLE_OAUTH_CLIENT_JSON");
  const redirectUri = (cfg.redirect_uris && cfg.redirect_uris[0]) || `${env.APP_ORIGIN || "https://seo.blueflutex.in"}/auth/google/callback`;
  return { clientId: cfg.client_id as string, clientSecret: cfg.client_secret as string, redirectUri: redirectUri as string };
}

function b64url(input: string) {
  return btoa(input).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function b64urlDecode(input: string) {
  const pad = input.length % 4 === 2 ? "==" : input.length % 4 === 3 ? "=" : "";
  return atob(input.replace(/-/g, "+").replace(/_/g, "/") + pad);
}

async function signState(secret: string, payload: object) {
  const body = b64url(JSON.stringify(payload));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  const sigB64 = b64url(String.fromCharCode(...new Uint8Array(sig)));
  return `${body}.${sigB64}`;
}
async function verifyState(secret: string, state: string) {
  const [body, sig] = state.split(".");
  if (!body || !sig) throw new Error("Invalid state");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("HMAC", key, Uint8Array.from(atob(sig.replace(/-/g, "+").replace(/_/g, "/") + (sig.length % 4 === 2 ? "==" : sig.length % 4 === 3 ? "=" : "")), c => c.charCodeAt(0)), new TextEncoder().encode(body));
  if (!ok) throw new Error("Invalid state signature");
  const payload = JSON.parse(b64urlDecode(body));
  if (!payload.exp || Date.now() > payload.exp) throw new Error("State expired");
  return payload as { uid: string; exp: number; returnTo: string };
}

googleAuthRoutes.get("/google/start", async (c) => {
  // Browser navigations don't send app auth headers; validate session cookie here.
  const cookie = c.req.header("Cookie") || "";
  const sessionPair = cookie.split(";").map(v=>v.trim()).find(v=>v.startsWith("session="));
  const token = sessionPair ? sessionPair.slice("session=".length) : "";
  if (!token) return c.redirect("/login?next=" + encodeURIComponent("/settings"));
  const tokenHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token)))).map(b=>b.toString(16).padStart(2,"0")).join("");
  const session = await c.env.DB.prepare("SELECT s.user_id, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at > datetime('now')").bind(tokenHash).first<any>();
  if (!session) return c.redirect("/login?next=" + encodeURIComponent("/settings"));
  if (session.role !== "admin") return c.redirect("/settings?google=error&reason=" + encodeURIComponent("Admin role required"));

  let client;
  try { client = getClient(c.env); } catch (e: any) { return c.redirect("/settings?google=error&reason=" + encodeURIComponent(e.message)); }
  const state = await signState(c.env.SESSION_SECRET, { uid: String(session.user_id), exp: Date.now() + 10 * 60 * 1000, returnTo: "/settings" });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", client.clientId);
  url.searchParams.set("redirect_uri", client.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", SCOPES.join(" "));
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", state);
  return c.redirect(url.toString());
});

googleAuthRoutes.get("/google/callback", async (c) => {
  const error = c.req.query("error");
  if (error) return c.redirect(`/settings?google=error&reason=${encodeURIComponent(error)}`);
  const code = c.req.query("code");
  const state = c.req.query("state");
  if (!code || !state) return c.redirect("/settings?google=error&reason=missing_params");
  let payload;
  try { payload = await verifyState(c.env.SESSION_SECRET, state); } catch (e: any) { return c.redirect(`/settings?google=error&reason=${encodeURIComponent(e.message)}`); }
  let client;
  try { client = getClient(c.env); } catch (e: any) { return c.redirect(`/settings?google=error&reason=${encodeURIComponent(e.message)}`); }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: client.clientId,
      client_secret: client.clientSecret,
      redirect_uri: client.redirectUri,
      grant_type: "authorization_code",
    }),
  });
  const tokenData = await tokenRes.json<any>();
  if (!tokenRes.ok) {
    const msg = tokenData?.error_description || tokenData?.error || "token_exchange_failed";
    return c.redirect(`/settings?google=error&reason=${encodeURIComponent(msg)}`);
  }

  // fetch email for display (no secrets returned)
  let email: string | null = null;
  try {
    const ui = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: `Bearer ${tokenData.access_token}` } });
    if (ui.ok) { const u = await ui.json<any>(); email = u.email ?? null; }
  } catch {}

  if (!tokenData.refresh_token) {
    return c.redirect("/settings?google=error&reason=" + encodeURIComponent("No refresh_token returned. Remove app access in Google Account and try again."));
  }
  const enc = await encryptString(c.env.SESSION_SECRET, JSON.stringify({
    refresh_token: tokenData.refresh_token,
    access_token: tokenData.access_token,
    scope: tokenData.scope,
    token_type: tokenData.token_type,
    expiry_date: tokenData.expires_in ? Date.now() + tokenData.expires_in * 1000 : null,
    email,
  }));

  const now = new Date().toISOString();
  const config = JSON.stringify({ oauth: "google", email, connected_by: payload.uid, secret_ref: "GOOGLE_OAUTH_TOKEN" });
  // store token once as a global setting in integrations-like row? simplest: upsert a special integration record per provider/website? 
  // We'll store encrypted token in a dedicated settings row in activity-safe table: use integrations config_encrypted for a global pseudo-website is not possible due FK.
  // Instead store in a new kv-like table via migration not available now; use D1 table "automation_jobs" not right.
  // Minimal safe approach: store encrypted token in integrations.config_encrypted for each google integration row (same encrypted blob).
  const rows = await c.env.DB.prepare("SELECT id, config_encrypted FROM integrations WHERE provider IN ('google_analytics','google_search_console')").all<any>();
  for (const row of (rows.results || [])) {
    let base: any = {};
    try { base = row.config_encrypted ? JSON.parse(row.config_encrypted) : {}; } catch {}
    base.oauth = "google";
    base.google_email = email;
    base.encrypted_token = enc;
    base.secret_ref = "GOOGLE_OAUTH_CLIENT_JSON";
    await c.env.DB.prepare("UPDATE integrations SET config_encrypted=?, status=CASE WHEN status='error' THEN 'disconnected' ELSE status END, updated_at=? WHERE id=?")
      .bind(JSON.stringify(base), now, row.id).run();
  }

  await c.env.DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), payload.uid, "google_oauth_connected", "google", JSON.stringify({ email, hasScope: !!tokenData.scope }), now).run();

  return c.redirect("/settings?google=connected");
});

googleAuthRoutes.get("/google/status", authMiddleware, requireRole("admin"), async (c) => {
  const row = await c.env.DB.prepare("SELECT config_encrypted FROM integrations WHERE provider IN ('google_analytics','google_search_console') AND config_encrypted LIKE '%encrypted_token%' LIMIT 1").first<any>();
  if (!row) return c.json({ connected: false });
  try {
    const cfg = JSON.parse(row.config_encrypted);
    return c.json({ connected: !!cfg.encrypted_token, email: cfg.google_email ?? null });
  } catch { return c.json({ connected: false }); }
});

export default googleAuthRoutes;
