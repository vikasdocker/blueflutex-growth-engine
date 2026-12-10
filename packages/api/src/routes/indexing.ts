import { Hono } from "hono";
import { AppEnv } from "../types";

export const indexingRoutes = new Hono<AppEnv>();

indexingRoutes.get("/checklist/:websiteId", async (c) => {
  try {
    const websiteId = c.req.param("websiteId");
    const { DB } = c.env;
    const site = await DB.prepare("SELECT id,name,domain,sitemap_url,search_console_property FROM websites WHERE id=?").bind(websiteId).first<any>();
    if (!site) return c.json({ error: "not_found", message: "Website not found" }, 404);

    const [gsc, ga4, bing, lastAudit, openIssues, publishedDocs] = await Promise.all([
      DB.prepare("SELECT status,last_sync_at FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(websiteId).first<any>(),
      DB.prepare("SELECT status,last_sync_at FROM integrations WHERE website_id=? AND provider='google_analytics'").bind(websiteId).first<any>(),
      DB.prepare("SELECT status,last_sync_at,config_encrypted FROM integrations WHERE website_id=? AND provider='bing_webmaster'").bind(websiteId).first<any>(),
      DB.prepare("SELECT detected_at,detail FROM seo_audits WHERE website_id=? ORDER BY detected_at DESC LIMIT 1").bind(websiteId).first<any>(),
      DB.prepare("SELECT COUNT(*) as n FROM seo_issues WHERE website_id=? AND status!='resolved'").bind(websiteId).first<any>(),
      DB.prepare("SELECT COUNT(*) as n FROM content_documents WHERE website_id=? AND status='published'").bind(websiteId).first<any>(),
    ]);

    const hasSitemap = !!(site.sitemap_url && String(site.sitemap_url).trim());
    const gscConnected = gsc?.status === "connected";
    const gaConnected = ga4?.status === "connected";
    let bingConfigured = bing?.status === "connected";
    let indexNowConfigured = !!(c.env as any).INDEXNOW_KEY;
    try {
      const cfg = bing?.config_encrypted ? JSON.parse(bing.config_encrypted) : {};
      if (cfg.indexnow_key) indexNowConfigured = true;
      if (cfg.api_key || cfg.indexnow_key) bingConfigured = true;
    } catch {}

    const hasAudit = !!lastAudit;
    const openIssueCount = Number((openIssues as any)?.n || 0);
    const publishedCount = Number((publishedDocs as any)?.n || 0);

    const items = [
      { key: "sitemap", label: "Sitemap URL configured", ok: hasSitemap, detail: hasSitemap ? String(site.sitemap_url) : "No sitemap_url set for website." },
      { key: "gsc_connected", label: "Google Search Console connected", ok: gscConnected, detail: gscConnected ? `Connected${gsc?.last_sync_at ? ", last sync " + gsc.last_sync_at : ""}` : "Not connected. Use Settings > Connect Google (OAuth)." },
      { key: "gsc_property", label: "Search Console property configured", ok: !!site.search_console_property, detail: site.search_console_property || "Missing search_console_property." },
      { key: "ga_connected", label: "Google Analytics connected", ok: gaConnected, detail: gaConnected ? `Connected${ga4?.last_sync_at ? ", last sync " + ga4.last_sync_at : ""}` : "Not connected (OAuth available in Settings)." },
      { key: "crawl", label: "Technical crawl/audit run", ok: hasAudit, detail: hasAudit ? `Last audit: ${lastAudit.detected_at}` : "No SEO audit found. Run Technical SEO audit." },
      { key: "issues", label: "No unresolved SEO issues", ok: hasAudit && openIssueCount === 0, detail: hasAudit ? `${openIssueCount} unresolved issue(s)` : "Run audit first." },
      { key: "published_content", label: "Published content exists", ok: publishedCount > 0, detail: `${publishedCount} published document(s)` },
      { key: "bing", label: "Bing Webmaster / IndexNow configured", ok: bingConfigured || indexNowConfigured, detail: (bingConfigured || indexNowConfigured) ? "Configured (IndexNow/Bing key present)." : "Optional: not configured. Add INDEXNOW_KEY worker secret or Bing integration config to enable submissions." },
    ];

    return c.json({
      ok: true,
      website: { id: site.id, name: site.name, domain: site.domain },
      summary: { passed: items.filter((i) => i.ok).length, total: items.length, readyForIndexingReview: hasSitemap && gscConnected && hasAudit },
      items,
      notes: [
        "Checklist is computed from real stored config/data. No submission/indexing claims are made.",
        "Bing/IndexNow submission is available when a real key is configured; otherwise reported as optional/not configured.",
        "Google service-account JSON may be stored, but OAuth is the supported working auth flow in this build.",
      ],
    });
  } catch (e: any) {
    return c.json({ error: "checklist_failed", message: String(e?.message || e) }, 500);
  }
});

indexingRoutes.post("/indexnow", async (c) => {
  try {
    const user = c.get("user");
    if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error: "forbidden", message: "Admin role required" }, 403);
    const body = await c.req.json().catch(() => ({} as any));
    const websiteId = String((body as any)?.website_id || "").trim();
    const url = String((body as any)?.url || "").trim();
    if (!websiteId || !url) return c.json({ error: "validation_error", message: "website_id and url are required" }, 400);
    const site = await c.env.DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(websiteId).first<any>();
    if (!site) return c.json({ error: "not_found", message: "Website not found" }, 404);
    const integ = await c.env.DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='bing_webmaster'").bind(websiteId).first<any>();
    let cfg: any = {};
    try { cfg = integ?.config_encrypted ? JSON.parse(integ.config_encrypted) : {}; } catch {}
    const key = String((c.env as any).INDEXNOW_KEY || cfg.indexnow_key || "").trim();
    if (!key) return c.json({ error: "not_configured", message: "IndexNow key not configured. Set INDEXNOW_KEY worker secret or Bing integration config.indexnow_key." }, 400);
    const host = new URL(site.domain).host;
    const payload = { host, key, urlList: [url] };
    const res = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
    const text = await res.text();
    const ok = res.status >= 200 && res.status < 300;
    await c.env.DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))")
      .bind(crypto.randomUUID(), user.id, "indexnow.submit", "website:" + site.id, JSON.stringify({ url, status: res.status, ok })).run();
    return c.json({ ok, submitted: ok, status: res.status, url, host, response: text.slice(0, 300), note: ok ? "IndexNow submission accepted by endpoint (real API response)." : "IndexNow endpoint returned non-success; see status/response." }, ok ? 200 : 502);
  } catch (e: any) {
    return c.json({ error: "indexnow_failed", message: String(e?.message || e) }, 500);
  }
});

export default indexingRoutes;
