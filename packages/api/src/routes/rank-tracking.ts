import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
import { googleApiFetch } from "../lib/google";

export const rankRoutes = new Hono<AppEnv>();
const TargetBody = z.object({ website_id: z.string().min(1).max(100), term: z.string().min(1).max(255), keyword_id: z.string().min(1).max(100).optional().nullable(), country: z.string().max(10).default("ALL"), device: z.string().max(20).default("ALL") });
const RunBody = z.object({ website_id: z.string().min(1).max(100), days: z.coerce.number().int().min(7).max(90).default(28) });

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

rankRoutes.get("/targets/:websiteId", async (c) => {
  const { DB } = c.env; const rows = await DB.prepare("SELECT * FROM rank_targets WHERE website_id=? ORDER BY created_at DESC LIMIT 200").bind(c.req.param("websiteId")).all();
  return c.json({ items: rows.results || [] });
});
rankRoutes.post("/targets", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = TargetBody.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env; const site = await DB.prepare("SELECT id FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT OR IGNORE INTO rank_targets (id,website_id,keyword_id,term,country,device,active,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?)")
    .bind(id, site.id, p.data.keyword_id ?? null, p.data.term.trim(), p.data.country, p.data.device, now, now).run();
  const row = await DB.prepare("SELECT * FROM rank_targets WHERE website_id=? AND lower(term)=lower(?) AND country=? AND device=?").bind(site.id, p.data.term.trim(), p.data.country, p.data.device).first();
  return c.json({ ok:true, item: row, note:"Rank target saved. Tracking uses real GSC query position (not a SERP-scraping rank provider)." }, 201);
});
rankRoutes.delete("/targets/:id", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  await c.env.DB.prepare("DELETE FROM rank_targets WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok:true });
});

rankRoutes.post("/run", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = RunBody.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain,search_console_property FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const siteUrl = await getGscSiteUrl(DB, c.env, site);
  if (!siteUrl) return c.json({ error:"gsc_not_connected", message:"No matching GSC property found. Connect/sync Google first." }, 400);
  const { results } = await DB.prepare("SELECT * FROM rank_targets WHERE website_id=? AND active=1 ORDER BY created_at DESC LIMIT 100").bind(site.id).all() as any;
  const targets = (results || []).slice(0,10); // cap to limit subrequests on CF free tier
  if (!targets.length) return c.json({ error:"no_targets", message:"Add rank targets first." }, 400);
  const end = daysAgoIso(1); const start = daysAgoIso(p.data.days);
  const rows:any[] = []; let upserted=0;
  for (const t of targets) {
    try {
      const data = await googleApiFetch(c.env, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, { method:'POST', body: JSON.stringify({ startDate:start, endDate:end, dimensions:["query","page"], rowLimit:5, dimensionFilterGroups:[{filters:[{dimension:"query", operator:"equals", expression:t.term}]}] }) });
      const best = ((data?.rows||[]) as any[]).sort((a,b)=>(a.position||999)-(b.position||999))[0];
      const pageUrl = best?.keys?.[1] || null;
      const position = best?.position != null ? Number(best.position) : null;
      const clicks = best?.clicks != null ? Math.round(best.clicks) : 0;
      const impressions = best?.impressions != null ? Math.round(best.impressions) : 0;
      const ctr = best?.ctr != null ? Number(best.ctr) : 0;
      const id = crypto.randomUUID();
      await DB.prepare("INSERT INTO rank_snapshots (id,rank_target_id,website_id,source,date,position,clicks,impressions,ctr,page_url,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(rank_target_id,date,source) DO UPDATE SET position=excluded.position,clicks=excluded.clicks,impressions=excluded.impressions,ctr=excluded.ctr,page_url=excluded.page_url,metadata_json=excluded.metadata_json")
        .bind(id, t.id, site.id, 'gsc', end, position, clicks, impressions, ctr, pageUrl, JSON.stringify({start,end,query:t.term,siteUrl,sourceLabel:'Google Search Console average position'})).run();
      upserted++; rows.push({ term:t.term, position, clicks, impressions, ctr, pageUrl, found: !!best });
    } catch (e:any) { rows.push({ term:t.term, error:String(e?.message||e) }); }
  }
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(), user.id, 'rank.track_gsc', 'website:'+site.id, JSON.stringify({targets:targets.length, upserted, start,end})).run();
  return c.json({ ok:true, site:{id:site.id,name:site.name}, siteUrl, start, end, upserted, totalTargets: (results||[]).length, trackedThisRun: targets.length, rows, note:"Real GSC-based position tracking. This is Google Search Console average position for the query/date window, not live SERP scraping. Country/device filters are stored for future SERP provider support. Capped to 10 targets/run for Cloudflare free-tier subrequest limits." });
});

rankRoutes.get("/snapshots/:websiteId", async (c) => {
  const { DB } = c.env;
  const rows = await DB.prepare(`SELECT s.*, t.term, t.country, t.device FROM rank_snapshots s JOIN rank_targets t ON t.id=s.rank_target_id WHERE s.website_id=? ORDER BY s.date DESC, t.term ASC LIMIT 500`).bind(c.req.param("websiteId")).all();
  return c.json({ items: rows.results || [] });
});

export default rankRoutes;
