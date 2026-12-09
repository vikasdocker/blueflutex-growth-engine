import { decryptString, encryptString } from "./crypto";
import type { AppEnv } from "../types";

type GoogleToken = {
  refresh_token: string;
  access_token?: string;
  scope?: string;
  token_type?: string;
  expiry_date?: number | null;
  email?: string | null;
};

function parseClient(env: AppEnv["Bindings"]) {
  const raw = env.GOOGLE_OAUTH_CLIENT_JSON;
  if (!raw) throw new Error("GOOGLE_OAUTH_CLIENT_JSON not configured");
  const parsed = JSON.parse(raw);
  const cfg = parsed.web || parsed.installed;
  if (!cfg?.client_id || !cfg?.client_secret) throw new Error("Invalid GOOGLE_OAUTH_CLIENT_JSON");
  return { clientId: String(cfg.client_id), clientSecret: String(cfg.client_secret) };
}

async function getStoredToken(env: AppEnv["Bindings"]) {
  const row = await env.DB.prepare(
    "SELECT id, config_encrypted FROM integrations WHERE config_encrypted LIKE '%encrypted_token%' LIMIT 1"
  ).first<any>();
  if (!row?.config_encrypted) throw new Error("Google not connected. Connect Google in Settings first.");
  const cfg = JSON.parse(row.config_encrypted);
  if (!cfg.encrypted_token) throw new Error("Google token missing. Reconnect Google in Settings.");
  const token = JSON.parse(await decryptString(env.SESSION_SECRET, cfg.encrypted_token)) as GoogleToken;
  if (!token.refresh_token) throw new Error("Missing refresh token. Reconnect Google in Settings.");
  return { rowId: row.id as string, cfg, token };
}

async function saveToken(env: AppEnv["Bindings"], _rowId: string, cfg: any, token: GoogleToken) {
  const enc = await encryptString(env.SESSION_SECRET, JSON.stringify(token));
  const { results } = await env.DB.prepare("SELECT id, config_encrypted FROM integrations WHERE config_encrypted LIKE '%encrypted_token%'").all<any>();
  for (const row of (results || [])) {
    let base:any = {};
    try { base = row.config_encrypted ? JSON.parse(row.config_encrypted) : {}; } catch {}
    base.encrypted_token = enc;
    base.google_email = token.email ?? base.google_email ?? null;
    await env.DB.prepare("UPDATE integrations SET config_encrypted=?, updated_at=datetime('now') WHERE id=?").bind(JSON.stringify(base), row.id).run();
  }
  // fallback (shouldn't happen)
  if (!results || results.length === 0) {
    const next = { ...cfg, encrypted_token: enc, google_email: token.email ?? cfg.google_email ?? null };
    await env.DB.prepare("UPDATE integrations SET config_encrypted=?, updated_at=datetime('now') WHERE id=?").bind(JSON.stringify(next), _rowId).run();
  }
}

export async function getGoogleAccessToken(env: AppEnv["Bindings"]): Promise<string> {
  const { rowId, cfg, token } = await getStoredToken(env);
  const now = Date.now();
  if (token.access_token && token.expiry_date && token.expiry_date - 60_000 > now) {
    return token.access_token;
  }
  const client = parseClient(env);
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: client.clientId,
      client_secret: client.clientSecret,
      refresh_token: token.refresh_token,
      grant_type: "refresh_token",
    }),
  });
  const data = await res.json<any>();
  if (!res.ok) {
    const msg = data?.error_description || data?.error || "Failed to refresh Google token";
    throw new Error(msg);
  }
  token.access_token = data.access_token;
  token.expiry_date = data.expires_in ? now + data.expires_in * 1000 : token.expiry_date ?? null;
  token.scope = data.scope ?? token.scope;
  token.token_type = data.token_type ?? token.token_type;
  await saveToken(env, rowId, cfg, token);
  return String(token.access_token);
}

export async function googleApiFetch(env: AppEnv["Bindings"], url: string, init?: RequestInit) {
  const accessToken = await getGoogleAccessToken(env);
  const res = await fetch(url, {
    ...init,
    headers: {
      "Authorization": `Bearer ${accessToken}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    const msg = data?.error?.message || data?.error_description || data?.error || `Google API ${res.status}`;
    throw new Error(String(msg));
  }
  return data;
}
