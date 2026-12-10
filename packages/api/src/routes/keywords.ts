import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
import { requireRole } from "../middleware/auth";
import { googleApiFetch } from "../lib/google";
export const keywordRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), cluster_id: z.string().min(1).max(100).optional().nullable(), term: z.string().min(1).max(255), intent: z.enum(["informational","transactional","navigational","commercial"]), search_volume: z.number().int().nonnegative().optional().nullable(), difficulty: z.number().int().min(0).max(100).optional().nullable(), source: z.string().min(1).max(100), status: z.enum(["new","validated","in_progress","published","rejected"]).optional() });

const DiscoverBody = z.object({ website_id: z.string().min(1).max(100), days: z.coerce.number().int().min(7).max(90).default(28), limit: z.coerce.number().int().min(1).max(100).default(50) });

const InsightsBody = z.object({ website_id: z.string().min(1).max(100), days: z.coerce.number().int().min(7).max(90).default(28), limit: z.coerce.number().int().min(1).max(250).default(100) });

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

keywordRoutes.post("/discover", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const { DB } = c.env;
  let body:any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = DiscoverBody.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const site = await DB.prepare("SELECT id,name,domain,search_console_property FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  // Resolve GSC property from stored integration config or heuristic
  const integ = await DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(site.id).first() as any;
  let cfg:any={}; try{ cfg = integ?.config_encrypted ? JSON.parse(integ.config_encrypted) : {}; }catch{}
  let siteUrl = cfg.matched_site_url || site.search_console_property || null;
  if (!siteUrl) {
    // try to discover
    const sites = await googleApiFetch(c.env, "https://www.googleapis.com/webmasters/v3/sites");
    const entries = (sites?.siteEntry||[]) as Array<{siteUrl:string}>;
    const host = new URL(site.domain).hostname.replace(/^www./,'');
    const found = entries.find(s=> (s.siteUrl||'').includes(host));
    siteUrl = found?.siteUrl || null;
  }
  if (!siteUrl) return c.json({ error:"gsc_not_connected", message:"No matching GSC property found for this site. Connect/sync Google first." }, 400);
  const end = new Date(Date.now()-24*60*60*1000).toISOString().slice(0,10);
  const start = new Date(Date.now()-p.data.days*24*60*60*1000).toISOString().slice(0,10);
  const data = await googleApiFetch(c.env, `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(siteUrl)}/searchAnalytics/query`, { method:'POST', body: JSON.stringify({ startDate:start, endDate:end, dimensions:['query'], rowLimit:p.data.limit }) });
  const rows = (data?.rows||[]) as Array<{keys:string[]; clicks?:number; impressions?:number; ctr?:number; position?:number}>;
  let inserted=0, updated=0;
  const score = (impr:number, ctr:number, pos:number) => {
    // Heuristic (transparent): reward impressions + weaker position + low CTR opportunity. No fake external volumes.
    const impScore = Math.min(40, Math.log10(impr + 1) * 20);
    const posScore = Math.min(35, Math.max(0, (pos - 1) * 2.2)); // worse rank => more room
    const ctrGap = Math.min(25, Math.max(0, (0.15 - ctr) * 120)); // low CTR vs rough expectation
    return Math.round(Math.max(0, Math.min(100, impScore + posScore + ctrGap)));
  };
  for (const r of rows) {
    const term = (r.keys?.[0]||'').trim(); if(!term) continue;
    const impressions = Math.round(r.impressions || 0);
    const clicks = Math.round(r.clicks || 0);
    const ctr = Number(r.ctr || 0);
    const position = Number(r.position || 0);
    const opportunity = score(impressions, ctr, position);
    const existing = await DB.prepare("SELECT id FROM keywords WHERE website_id=? AND lower(term)=lower(?) LIMIT 1").bind(site.id, term).first() as any;
    if (existing) { await DB.prepare("UPDATE keywords SET source='gsc', impressions=?, clicks=?, ctr=?, position=?, opportunity_score=?, updated_at=datetime('now') WHERE id=?").bind(impressions, clicks, ctr, position, opportunity, existing.id).run(); updated++; }
    else { await DB.prepare("INSERT INTO keywords (id,website_id,cluster_id,term,intent,search_volume,difficulty,source,status,impressions,clicks,ctr,position,opportunity_score,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(), site.id, null, term, 'informational', null, null, 'gsc', 'new', impressions, clicks, ctr, position, opportunity, new Date().toISOString(), new Date().toISOString()).run(); inserted++; }
  }
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(), user.id, 'keywords.discover_gsc', 'website:'+site.id, JSON.stringify({siteUrl, rows:rows.length, inserted, updated, start, end})).run();
  return c.json({ ok:true, site:site.name, siteUrl, start, end, rows:rows.length, inserted, updated, note:'Keywords imported from real GSC query data with real metrics. Opportunity score is a transparent heuristic; volume/difficulty not fabricated.' });
});
keywordRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, breakdown] = await DB.batch([
    DB.prepare("SELECT * FROM keywords ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off),
    DB.prepare("SELECT intent, COUNT(*) AS count FROM keywords GROUP BY intent"),
  ]);
  const groups = breakdown.results as { intent: string; count: number }[];
  const countsByIntent = Object.fromEntries(groups.map(({ intent, count }) => [intent, count]));
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  return c.json({ items: items.results, total, page, pageSize, countsByIntent });
});
keywordRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM keywords WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Keyword not found" }, 404);
  return c.json(r);
});
keywordRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO keywords (id,website_id,cluster_id,term,intent,search_volume,difficulty,source,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, p.data.website_id, p.data.cluster_id??null, p.data.term, p.data.intent, p.data.search_volume??null, p.data.difficulty??null, p.data.source, p.data.status?? "new", now, now).run();
  return c.json(await DB.prepare("SELECT * FROM keywords WHERE id=?").bind(id).first(), 201);
});
keywordRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM keywords WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const now = new Date().toISOString(); const f: string[] = []; const v: unknown[] = []; const d = p.data;
  const setters: Record<string, unknown> = {};
  if (d.website_id!==undefined) setters.website_id = d.website_id;
  if (d.cluster_id!==undefined) setters.cluster_id = d.cluster_id??null;
  if (d.term!==undefined) setters.term = d.term;
  if (d.intent!==undefined) setters.intent = d.intent;
  if (d.search_volume!==undefined) setters.search_volume = d.search_volume??null;
  if (d.difficulty!==undefined) setters.difficulty = d.difficulty??null;
  if (d.source!==undefined) setters.source = d.source;
  if (d.status!==undefined) setters.status = d.status;
  for (const [k,val] of Object.entries(setters)){ f.push(`${k}=?`); v.push(val); }
  f.push("updated_at=?"); v.push(now, c.req.param("id"));
  await DB.prepare(`UPDATE keywords SET ${f.join(",")} WHERE id=?`).bind(...v).run();
  return c.json(await DB.prepare("SELECT * FROM keywords WHERE id=?").bind(c.req.param("id")).first());
});
keywordRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM keywords WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM keywords WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
