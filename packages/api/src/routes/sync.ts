import { Hono } from "hono";
import type { AppEnv } from "../types";
import { authMiddleware, requireRole } from "../middleware/auth";
import { googleApiFetch } from "../lib/google";

export const syncRoutes = new Hono<AppEnv>();
syncRoutes.use("*", authMiddleware, requireRole("admin"));

type SiteRow = { id: string; name: string; domain: string; search_console_property: string | null };

function normalizeUrl(u: string) { return u.endsWith("/") ? u : u + "/"; }
function daysAgo(n: number) { const d = new Date(Date.now() - n * 24 * 60 * 60 * 1000); return d.toISOString().slice(0, 10); }

async function listGscSites(env: AppEnv["Bindings"]) {
  const data = await googleApiFetch(env, "https://www.googleapis.com/webmasters/v3/sites");
  return (data?.siteEntry || []) as Array<{ siteUrl: string; permissionLevel: string }>;
}

function pickGscSite(sites: Array<{ siteUrl: string; permissionLevel: string }>, site: SiteRow) {
  const domain = normalizeUrl(site.domain);
  const scProp = site.search_console_property ? normalizeUrl(site.search_console_property) : null;
  const host = new URL(site.domain).hostname.replace(/^www\./, "");
  const candidates = [scProp, domain, `sc-domain:${host}`].filter(Boolean) as string[];
  for (const c of candidates) {
    const found = sites.find(s => s.siteUrl === c || normalizeUrl(s.siteUrl) === c);
    if (found) return found.siteUrl;
  }
  const byHost = sites.find(s => (s.siteUrl || "").includes(host));
  return byHost?.siteUrl || null;
}

async function syncGscForSite(env: AppEnv["Bindings"], site: SiteRow, siteUrl: string) {
  const endDate = daysAgo(1);
  const startDate = daysAgo(30);
  const data = await googleApiFetch(env, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, {
    method: "POST",
    body: JSON.stringify({ startDate, endDate, dimensions: ["date"], rowLimit: 1000 }),
  });
  const rows = (data?.rows || []) as Array<{ keys: string[]; clicks?: number; impressions?: number; ctr?: number; position?: number }>;
  let upserted = 0;
  for (const r of rows) {
    const date = r.keys?.[0];
    if (!date) continue;
    await env.DB.prepare(`INSERT INTO analytics_snapshots (id,website_id,date,source,impressions,clicks,ctr,position,sessions,indexed_pages,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
      ON CONFLICT(website_id,date,source) DO UPDATE SET impressions=excluded.impressions, clicks=excluded.clicks, ctr=excluded.ctr, position=excluded.position, sessions=excluded.sessions, indexed_pages=excluded.indexed_pages`)
      .bind(crypto.randomUUID(), site.id, date, "gsc", Math.round(r.impressions || 0), Math.round(r.clicks || 0), r.ctr ?? 0, r.position ?? 0, null, null).run();
    upserted++;
  }
  const row = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(site.id).first<any>();
  let cfg:any={}; try{cfg=row?.config_encrypted?JSON.parse(row.config_encrypted):{};}catch{}
  cfg.last_error=null; cfg.matched_site_url=siteUrl;
  await env.DB.prepare("UPDATE integrations SET status='connected', last_sync_at=datetime('now'), updated_at=datetime('now'), config_encrypted=? WHERE website_id=? AND provider='google_search_console'")
    .bind(JSON.stringify(cfg), site.id).run();
  return { site: site.name, siteUrl, rows: rows.length, upserted, startDate, endDate };
}

async function syncGa4ForSite(env: AppEnv["Bindings"], site: SiteRow) {
  const integration = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_analytics'").bind(site.id).first<any>();
  let cfg: any = {};
  try { cfg = integration?.config_encrypted ? JSON.parse(integration.config_encrypted) : {}; } catch {}
  const propertyId = String(cfg.ga4_property_id || "").trim();
  if (!propertyId) throw new Error(`Missing GA4 property ID for ${site.name}`);
  const endDate = daysAgo(1);
  const startDate = daysAgo(30);
  const data = await googleApiFetch(env, `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`, {
    method: "POST",
    body: JSON.stringify({ dateRanges: [{ startDate, endDate }], dimensions: [{ name: "date" }], metrics: [{ name: "sessions" }, { name: "totalUsers" }, { name: "screenPageViews" }], limit: 1000 }),
  });
  const rows = (data?.rows || []) as Array<{ dimensionValues?: Array<{ value: string }>; metricValues?: Array<{ value: string }> }>;
  let upserted = 0;
  for (const r of rows) {
    const rawDate = r.dimensionValues?.[0]?.value;
    if (!rawDate || rawDate.length !== 8) continue;
    const date = `${rawDate.slice(0,4)}-${rawDate.slice(4,6)}-${rawDate.slice(6,8)}`;
    const sessions = Number(r.metricValues?.[0]?.value || 0);
    await env.DB.prepare(`INSERT INTO analytics_snapshots (id,website_id,date,source,impressions,clicks,ctr,position,sessions,indexed_pages,created_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))
      ON CONFLICT(website_id,date,source) DO UPDATE SET impressions=excluded.impressions, clicks=excluded.clicks, ctr=excluded.ctr, position=excluded.position, sessions=excluded.sessions, indexed_pages=excluded.indexed_pages`)
      .bind(crypto.randomUUID(), site.id, date, "ga4", null, null, null, null, Math.round(sessions), null).run();
    upserted++;
  }
  const row2 = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_analytics'").bind(site.id).first<any>();
  let cfg2:any={}; try{cfg2=row2?.config_encrypted?JSON.parse(row2.config_encrypted):{};}catch{}
  cfg2.last_error=null;
  await env.DB.prepare("UPDATE integrations SET status='connected', last_sync_at=datetime('now'), updated_at=datetime('now'), config_encrypted=? WHERE website_id=? AND provider='google_analytics'")
    .bind(JSON.stringify(cfg2), site.id).run();
  return { site: site.name, propertyId, rows: rows.length, upserted, startDate, endDate };
}

async function getSites(env: AppEnv["Bindings"]) {
  const { results } = await env.DB.prepare("SELECT id,name,domain,search_console_property FROM websites WHERE status='active' ORDER BY name").all<SiteRow>();
  return results || [];
}

export async function runGoogleSync(env: AppEnv["Bindings"], actorId: string | null, only: string = "all") {
  const sites = await getSites(env);
  const out: any = { ok: true, gsc: [], ga4: [], errors: [] };

  if (only === "all" || only === "gsc") {
    try {
      const gscSites = await listGscSites(env);
      for (const site of sites) {
        try {
          const matched = pickGscSite(gscSites, site);
          if (!matched) {
            const erow = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(site.id).first<any>();
            let ecfg:any={}; try{ecfg=erow?.config_encrypted?JSON.parse(erow.config_encrypted):{};}catch{}
            ecfg.last_error="No matching GSC property found for this site (grant access or set correct property).";
            await env.DB.prepare("UPDATE integrations SET status='error', updated_at=datetime('now'), config_encrypted=? WHERE website_id=? AND provider='google_search_console'").bind(JSON.stringify(ecfg), site.id).run();
            out.errors.push({ site: site.name, provider: "gsc", error: "No matching GSC property found / access not granted" });
            continue;
          }
          out.gsc.push(await syncGscForSite(env, site, matched));
        } catch (e: any) {
          const erow = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(site.id).first<any>();
          let ecfg:any={}; try{ecfg=erow?.config_encrypted?JSON.parse(erow.config_encrypted):{};}catch{}
          ecfg.last_error=String(e?.message||e);
          await env.DB.prepare("UPDATE integrations SET status='error', updated_at=datetime('now'), config_encrypted=? WHERE website_id=? AND provider='google_search_console'").bind(JSON.stringify(ecfg), site.id).run();
          out.errors.push({ site: site.name, provider: "gsc", error: String(e?.message || e) });
        }
      }
    } catch (e: any) {
      out.errors.push({ provider: "gsc", error: String(e?.message || e) });
    }
  }

  if (only === "all" || only === "ga4") {
    for (const site of sites) {
      try {
        out.ga4.push(await syncGa4ForSite(env, site));
      } catch (e: any) {
        const erow = await env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_analytics'").bind(site.id).first<any>();
        let ecfg:any={}; try{ecfg=erow?.config_encrypted?JSON.parse(erow.config_encrypted):{};}catch{}
        ecfg.last_error=String(e?.message||e);
        await env.DB.prepare("UPDATE integrations SET status='error', updated_at=datetime('now'), config_encrypted=? WHERE website_id=? AND provider='google_analytics'").bind(JSON.stringify(ecfg), site.id).run();
        out.errors.push({ site: site.name, provider: "ga4", error: String(e?.message || e) });
      }
    }
  }

  out.ok = out.errors.length === 0;
  await env.DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))")
    .bind(crypto.randomUUID(), actorId, "google_sync", "google", JSON.stringify({ ok: out.ok, gsc: out.gsc.length, ga4: out.ga4.length, errors: out.errors.length })).run();
  return out;
}

syncRoutes.post("/google", async (c) => {
  const body = await c.req.json().catch(() => ({} as any)) as any;
  const only = (body?.provider as string | undefined) || "all";
  const out = await runGoogleSync(c.env, (c.get("user") as any)?.id ?? null, only);
  return c.json(out, out.ok ? 200 : 207);
});

export default syncRoutes;
