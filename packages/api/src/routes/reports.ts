import { Hono } from "hono";
import { AppEnv } from "../types";

export const reportsRoutes = new Hono<AppEnv>();

reportsRoutes.get("/content-performance/:websiteId", async (c) => {
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(c.req.param("websiteId")).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const docs = await DB.prepare("SELECT id,title,slug,status,publish_url,published_at,created_at FROM content_documents WHERE website_id=? ORDER BY COALESCE(published_at, created_at) DESC LIMIT 50").bind(site.id).all<any>();
  const items = [] as any[];
  for (const d of (docs.results||[])) {
    const pub = d.published_at ? String(d.published_at).slice(0,10) : null;
    let beforeGsc=null as any, afterGsc=null as any, beforeGa4=null as any, afterGa4=null as any;
    if (pub) {
      beforeGsc = await DB.prepare("SELECT COUNT(*) as days, SUM(clicks) as clicks, SUM(impressions) as impressions, AVG(ctr) as ctr, AVG(position) as position FROM analytics_snapshots WHERE website_id=? AND source='gsc' AND date < ? AND date >= date(?, '-28 day')").bind(site.id, pub, pub).first<any>();
      afterGsc = await DB.prepare("SELECT COUNT(*) as days, SUM(clicks) as clicks, SUM(impressions) as impressions, AVG(ctr) as ctr, AVG(position) as position FROM analytics_snapshots WHERE website_id=? AND source='gsc' AND date >= ? AND date < date(?, '+28 day')").bind(site.id, pub, pub).first<any>();
      beforeGa4 = await DB.prepare("SELECT COUNT(*) as days, SUM(sessions) as sessions FROM analytics_snapshots WHERE website_id=? AND source='ga4' AND date < ? AND date >= date(?, '-28 day')").bind(site.id, pub, pub).first<any>();
      afterGa4 = await DB.prepare("SELECT COUNT(*) as days, SUM(sessions) as sessions FROM analytics_snapshots WHERE website_id=? AND source='ga4' AND date >= ? AND date < date(?, '+28 day')").bind(site.id, pub, pub).first<any>();
    }
    items.push({
      id:d.id, title:d.title, slug:d.slug, status:d.status, publish_url:d.publish_url, published_at:d.published_at,
      window_days: 28,
      gsc_before: beforeGsc ? { days:Number(beforeGsc.days||0), clicks:Number(beforeGsc.clicks||0), impressions:Number(beforeGsc.impressions||0), ctr: beforeGsc.ctr==null?null:+Number(beforeGsc.ctr).toFixed(4), position: beforeGsc.position==null?null:+Number(beforeGsc.position).toFixed(2) } : null,
      gsc_after: afterGsc ? { days:Number(afterGsc.days||0), clicks:Number(afterGsc.clicks||0), impressions:Number(afterGsc.impressions||0), ctr: afterGsc.ctr==null?null:+Number(afterGsc.ctr).toFixed(4), position: afterGsc.position==null?null:+Number(afterGsc.position).toFixed(2) } : null,
      ga4_sessions_before: beforeGa4 ? { days:Number(beforeGa4.days||0), sessions:Number(beforeGa4.sessions||0) } : null,
      ga4_sessions_after: afterGa4 ? { days:Number(afterGa4.days||0), sessions:Number(afterGa4.sessions||0) } : null,
    });
  }
  return c.json({ ok:true, site, items, note:"Real before/after metrics from stored GSC/GA4 snapshots around published_at (28-day windows). No attribution model; values are site-level snapshot aggregates, not page-level causal impact." });
});

export default reportsRoutes;
