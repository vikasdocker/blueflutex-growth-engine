import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
import { googleApiFetch } from "../lib/google";

export const insightsRoutes = new Hono<AppEnv>();
const Body = z.object({ website_id: z.string().min(1).max(100), days: z.coerce.number().int().min(7).max(90).default(28), limit: z.coerce.number().int().min(1).max(250).default(100) });

async function getGscSiteUrl(DB:any, env:any, site:any){
  const integ = await DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(site.id).first() as any;
  let cfg:any={}; try{ cfg = integ?.config_encrypted ? JSON.parse(integ.config_encrypted) : {}; }catch{}
  let siteUrl = cfg.matched_site_url || site.search_console_property || null;
  if (!siteUrl) {
    const sites = await googleApiFetch(env, "https://www.googleapis.com/webmasters/v3/sites");
    const entries = (sites?.siteEntry||[]) as Array<{siteUrl:string}>;
    const host = new URL(site.domain).hostname.replace(/^www./,'');
    const found = entries.find((s:any)=> (s.siteUrl||'').includes(host));
    siteUrl = found?.siteUrl || null;
  }
  return siteUrl;
}
function daysAgoIso(n:number){ return new Date(Date.now()-n*24*60*60*1000).toISOString().slice(0,10); }

insightsRoutes.get("/search-positions/:websiteId", async (c) => {
  const websiteId = z.string().min(1).max(100).safeParse(c.req.param("websiteId"));
  if (!websiteId.success) return c.json({ error: "Invalid website ID" }, 400);
  const countsByPosition = await c.env.DB.prepare(`
    SELECT
      COUNT(CASE WHEN position BETWEEN 1 AND 3 THEN 1 END) AS top3,
      COUNT(CASE WHEN position > 3 AND position <= 10 THEN 1 END) AS top10,
      COUNT(CASE WHEN position > 10 AND position <= 20 THEN 1 END) AS top20,
      COUNT(CASE WHEN position > 20 THEN 1 END) AS beyond20,
      COUNT(CASE WHEN position IS NULL OR position < 1 THEN 1 END) AS unreported
    FROM keywords
    WHERE website_id = ? AND source = 'gsc'
  `).bind(websiteId.data).first<Record<string, number>>();
  return c.json({ countsByPosition });
});

insightsRoutes.post("/gsc-pages", async (c) => {
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Body.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain,search_console_property FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const siteUrl = await getGscSiteUrl(DB, c.env, site);
  if (!siteUrl) return c.json({ error:"gsc_not_connected", message:"No matching GSC property found. Connect/sync Google first." }, 400);
  const end = daysAgoIso(1); const start = daysAgoIso(p.data.days);
  const prevEnd = daysAgoIso(p.data.days+1); const prevStart = daysAgoIso(p.data.days*2);
  const q = { startDate:start, endDate:end, dimensions:["query","page"], rowLimit:p.data.limit };
  const data = await googleApiFetch(c.env, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, { method:'POST', body: JSON.stringify(q) });
  const rows = ((data?.rows||[]) as any[]).map(r=>({ query:String(r.keys?.[0]||""), page:String(r.keys?.[1]||""), clicks:Math.round(r.clicks||0), impressions:Math.round(r.impressions||0), ctr:Number(r.ctr||0), position:Number(r.position||0) })).filter(r=>r.query && r.page);
  // previous period for decline detection (query dimension only to limit size)
  let prevByQuery: Record<string, any> = {};
  try {
    const prev = await googleApiFetch(c.env, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, { method:'POST', body: JSON.stringify({ startDate:prevStart, endDate:prevEnd, dimensions:["query"], rowLimit:p.data.limit }) });
    for (const r of ((prev?.rows||[]) as any[])) prevByQuery[String(r.keys?.[0]||"")] = { clicks:Math.round(r.clicks||0), impressions:Math.round(r.impressions||0), ctr:Number(r.ctr||0), position:Number(r.position||0) };
  } catch (e) { /* previous window is best-effort; current window still real */ }

  const byQuery: Record<string, any[]> = {};
  for (const r of rows) { (byQuery[r.query] ||= []).push(r); }
  const cannibalization = Object.entries(byQuery).map(([query, pages])=>{
    const sorted=[...pages].sort((a,b)=>b.impressions-a.impressions||a.position-b.position);
    return { query, pages: sorted.length, totalClicks: sorted.reduce((s,x)=>s+x.clicks,0), totalImpressions: sorted.reduce((s,x)=>s+x.impressions,0), topPages: sorted.slice(0,3).map(x=>({page:x.page, clicks:x.clicks, impressions:x.impressions, position:+x.position.toFixed(2), ctr:+x.ctr.toFixed(4)})) };
  }).filter(x=>x.pages>1).sort((a,b)=>b.totalImpressions-a.totalImpressions).slice(0,25);

  const opportunities = rows.filter(r=>r.impressions>=20 && r.position>=4 && r.position<=20 && r.ctr < 0.05)
    .map(r=>{ const prev=prevByQuery[r.query]; return { ...r, ctr:+r.ctr.toFixed(4), position:+r.position.toFixed(2), prevClicks: prev?.clicks ?? null, clicksDelta: prev ? r.clicks - prev.clicks : null, reason: "High impressions, low CTR" }; })
    .sort((a,b)=>b.impressions-a.impressions).slice(0,25);

  const declining = rows.map(r=>{ const prev=prevByQuery[r.query]; if(!prev) return null; const delta=r.clicks-prev.clicks; return { query:r.query, page:r.page, clicks:r.clicks, prevClicks:prev.clicks, clicksDelta:delta, impressions:r.impressions, prevImpressions:prev.impressions, position:+r.position.toFixed(2), prevPosition:+Number(prev.position||0).toFixed(2) }; })
    .filter((r:any)=>r && r.prevClicks>=5 && r.clicksDelta <= -Math.max(3, Math.round(r.prevClicks*0.2)))
    .sort((a:any,b:any)=>a.clicksDelta-b.clicksDelta).slice(0,25);

  return c.json({ ok:true, site:{id:site.id,name:site.name,domain:site.domain}, siteUrl, start, end, prevStart, prevEnd, totals:{ rows:rows.length, queries:Object.keys(byQuery).length, cannibalization:cannibalization.length, opportunities:opportunities.length, declining:declining.length }, cannibalization, opportunities, declining, rows: rows.slice(0,100), note:"Real GSC query+page data. Opportunity/decline/cannibalization are deterministic heuristics over real metrics; no fake data." });
});

insightsRoutes.post("/ga4-landing-pages", async (c) => {
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Body.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const integration = await DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_analytics'").bind(site.id).first() as any;
  let cfg: any = {}; try { cfg = integration?.config_encrypted ? JSON.parse(integration.config_encrypted) : {}; } catch {}
  const propertyId = String(cfg.ga4_property_id || "").trim();
  if (!propertyId) return c.json({ error:"ga4_not_connected", message:"Missing GA4 property ID for this site." }, 400);
  const endDate = daysAgoIso(1); const startDate = daysAgoIso(p.data.days);
  const data = await googleApiFetch(c.env, `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(propertyId)}:runReport`, {
    method:"POST", body: JSON.stringify({ dateRanges:[{startDate,endDate}], dimensions:[{name:"landingPagePlusQueryString"}], metrics:[{name:"sessions"},{name:"totalUsers"},{name:"engagementRate"},{name:"keyEvents"}], limit: Math.min(p.data.limit,100), orderBys:[{metric:{metricName:"sessions"}, desc:true}] })
  });
  const rows = ((data?.rows||[]) as any[]).map(r=>({ landingPage:String(r.dimensionValues?.[0]?.value||""), sessions:Number(r.metricValues?.[0]?.value||0), totalUsers:Number(r.metricValues?.[1]?.value||0), engagementRate:Number(r.metricValues?.[2]?.value||0), keyEvents:Number(r.metricValues?.[3]?.value||0) })).filter(r=>r.landingPage);
  return c.json({ ok:true, site:{id:site.id,name:site.name,domain:site.domain}, propertyId, startDate, endDate, rows, note:"Real GA4 landing page report. Key events depend on GA4 property configuration." });
});

export default insightsRoutes;
