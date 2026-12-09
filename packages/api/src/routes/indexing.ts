import { Hono } from "hono";
import { AppEnv } from "../types";

export const indexingRoutes = new Hono<AppEnv>();

indexingRoutes.get("/checklist/:websiteId", async (c) => {
  try {
  const websiteId = c.req.param("websiteId");
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain,sitemap_url,search_console_property,ga4_property_id FROM websites WHERE id=?").bind(websiteId).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);

  const [gsc, ga4, lastAudit, openIssues, publishedDocs, lastSync] = await Promise.all([
    DB.prepare("SELECT status,last_sync_at FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(websiteId).first<any>(),
    DB.prepare("SELECT status,last_sync_at FROM integrations WHERE website_id=? AND provider='google_analytics'").bind(websiteId).first<any>(),
    DB.prepare("SELECT detected_at,detail FROM seo_audits WHERE website_id=? ORDER BY detected_at DESC LIMIT 1").bind(websiteId).first<any>(),
    DB.prepare("SELECT COUNT(*) as n FROM seo_issues WHERE website_id=? AND status!='resolved'").bind(websiteId).first<any>(),
    DB.prepare("SELECT COUNT(*) as n FROM content_documents WHERE website_id=? AND status='published'").bind(websiteId).first<any>(),
    DB.prepare("SELECT timestamp FROM activity_logs WHERE target='google_sync' ORDER BY timestamp DESC LIMIT 1").first<any>(),
  ]);

  const hasSitemap = !!(site.sitemap_url && String(site.sitemap_url).trim());
  const gscConnected = gsc?.status === 'connected';
  const gaConnected = ga4?.status === 'connected';
  const hasAudit = !!lastAudit;
  const openIssueCount = Number((openIssues as any)?.n || 0);
  const publishedCount = Number((publishedDocs as any)?.n || 0);

  const items = [
    { key: "sitemap", label: "Sitemap URL configured", ok: hasSitemap, detail: hasSitemap ? String(site.sitemap_url) : "No sitemap_url set for website." },
    { key: "gsc_connected", label: "Google Search Console connected", ok: gscConnected, detail: gscConnected ? `Connected${gsc?.last_sync_at ? ", last sync " + gsc.last_sync_at : ""}` : "Not connected. Use Settings > Connect Google." },
    { key: "gsc_property", label: "Search Console property configured", ok: !!site.search_console_property, detail: site.search_console_property || "Missing search_console_property." },
    { key: "ga_connected", label: "Google Analytics connected", ok: gaConnected, detail: gaConnected ? `Connected${ga4?.last_sync_at ? ", last sync " + ga4.last_sync_at : ""}` : "Not connected." },
    { key: "crawl", label: "Technical crawl/audit run", ok: hasAudit, detail: hasAudit ? `Last audit: ${lastAudit.detected_at}` : "No SEO audit found. Run Technical SEO audit." },
    { key: "issues", label: "No unresolved SEO issues", ok: hasAudit && openIssueCount === 0, detail: hasAudit ? `${openIssueCount} unresolved issue(s)` : "Run audit first." },
    { key: "published_content", label: "Published content exists", ok: publishedCount > 0, detail: `${publishedCount} published document(s)` },
    { key: "bing", label: "Bing Webmaster integration", ok: false, detail: "Not configured (no Bing integration/token in this build)." },
  ];

  return c.json({
    ok: true,
    website: { id: site.id, name: site.name, domain: site.domain },
    summary: { passed: items.filter(i=>i.ok).length, total: items.length, readyForIndexingReview: hasSitemap && gscConnected && hasAudit },
    items,
    notes: [
      "Checklist is computed from real stored config/data. No submission/indexing claims are made.",
      "Bing/IndexNow submission not implemented because no Bing credentials/API are configured.",
    ],
  });
  } catch (e:any) {
    return c.json({ error: "checklist_failed", message: String(e?.message || e) }, 500);
  }
});

export default indexingRoutes;
