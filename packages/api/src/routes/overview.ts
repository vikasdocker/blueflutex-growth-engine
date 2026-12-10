import { Hono } from "hono";
import { AppEnv } from "../types";

export const overviewRoutes = new Hono<AppEnv>();

overviewRoutes.get("/summary", async (c) => {
  const { DB } = c.env;
  const [sites, keywords, docs, issues, jobs, lastSync, lastAudit, searchShare] = await Promise.all([
    DB.prepare("SELECT COUNT(*) as n FROM websites").first<any>(),
    DB.prepare("SELECT COUNT(*) as n FROM keywords").first<any>(),
    DB.prepare("SELECT COUNT(*) as n FROM content_documents").first<any>(),
    DB.prepare("SELECT COUNT(*) as n FROM seo_issues WHERE status!='resolved'").first<any>(),
    DB.prepare("SELECT COUNT(*) as n FROM automation_jobs WHERE enabled=1").first<any>(),
    DB.prepare("SELECT timestamp FROM activity_logs WHERE action='google.sync' OR target='google_sync' ORDER BY timestamp DESC LIMIT 1").first<any>(),
    DB.prepare("SELECT detected_at FROM seo_audits ORDER BY detected_at DESC LIMIT 1").first<any>(),
    DB.prepare("SELECT w.id,w.name,SUM(a.impressions) AS impressions,SUM(a.clicks) AS clicks FROM websites w LEFT JOIN analytics_snapshots a ON a.website_id=w.id AND a.source='gsc' AND a.date BETWEEN date('now','-27 days') AND date('now') GROUP BY w.id,w.name ORDER BY w.name,w.id").all<{ id: string; name: string; impressions: number | null; clicks: number | null }>(),
  ]);
  const latest = await DB.prepare("SELECT * FROM analytics_snapshots ORDER BY date DESC LIMIT 1").first<any>();
  const perSite = await DB.prepare(`
    SELECT w.id,w.name,w.domain,
      (SELECT COUNT(*) FROM keywords k WHERE k.website_id=w.id) as keywords,
      (SELECT COUNT(*) FROM content_documents d WHERE d.website_id=w.id AND d.status='published') as published_docs,
      (SELECT COUNT(*) FROM seo_issues i WHERE i.website_id=w.id AND i.status!='resolved') as open_issues
    FROM websites w ORDER BY w.created_at DESC LIMIT 20
  `).all<any>();
  return c.json({
    ok: true,
    totals: {
      websites: Number(sites?.n || 0),
      keywords: Number(keywords?.n || 0),
      content_documents: Number(docs?.n || 0),
      open_seo_issues: Number(issues?.n || 0),
      enabled_jobs: Number(jobs?.n || 0),
    },
    latestAnalytics: latest || null,
    searchShare: { days: 28, sites: searchShare.results },
    latest: {
      last_google_sync_at: lastSync?.timestamp || null,
      last_seo_audit_at: lastAudit?.detected_at || null,
    },
    sites: perSite.results || [],
    note: "Real aggregated values from D1. No fake metrics.",
  });
});

export default overviewRoutes;
