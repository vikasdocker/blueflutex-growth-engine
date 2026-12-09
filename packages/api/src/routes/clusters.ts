import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const clusterRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), name: z.string().min(1).max(255), intent: z.enum(["informational","transactional","navigational","commercial"]) });

const AutoBody = z.object({ website_id: z.string().min(1).max(100) });
function normTerm(t:string){ return t.toLowerCase().replace(/[^a-z0-9s]/g,' ').replace(/s+/g,' ').trim(); }
function clusterName(term:string){ const parts = normTerm(term).split(' ').filter(Boolean); if(parts.length===0) return 'general'; return parts.slice(0, Math.min(3, parts.length)).join(' '); }
function inferIntent(term:string): 'informational'|'transactional'|'navigational'|'commercial' {
  const t = normTerm(term);
  if (/(buy|price|pricing|cost|quote|hire|service|services|near me|book|order)/.test(t)) return 'transactional';
  if (/(best|vs|versus|review|reviews|compare|comparison|alternative|alternatives|top)/.test(t)) return 'commercial';
  if (/(login|log in|sign in|official|website|contact)/.test(t)) return 'navigational';
  return 'informational';
}
clusterRoutes.post("/auto", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  let body:any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = AutoBody.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name FROM websites WHERE id=?").bind(p.data.website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const { results } = await DB.prepare("SELECT id,term,cluster_id,intent FROM keywords WHERE website_id=? ORDER BY created_at DESC LIMIT 500").bind(site.id).all<any>();
  const keywords = results || [];
  if (keywords.length === 0) return c.json({ ok:true, site: site.name, createdClusters:0, assigned:0, message:"No keywords to cluster. Import GSC queries first." });
  // build/load clusters by normalized name
  const existing = await DB.prepare("SELECT id,name,intent FROM keyword_clusters WHERE website_id=?").bind(site.id).all<any>();
  const byName = new Map<string, any>();
  for (const cl of (existing.results||[])) byName.set(normTerm(cl.name), cl);
  let createdClusters=0, assigned=0;
  const now = new Date().toISOString();
  for (const kw of keywords) {
    if (kw.cluster_id) continue;
    const name = clusterName(kw.term);
    const key = normTerm(name);
    let cl = byName.get(key);
    if (!cl) {
      const id = crypto.randomUUID();
      const intent = inferIntent(kw.term);
      await DB.prepare("INSERT INTO keyword_clusters (id,website_id,name,intent,created_at) VALUES (?,?,?,?,?)").bind(id, site.id, name, intent, now).run();
      cl = { id, name, intent };
      byName.set(key, cl);
      createdClusters++;
    }
    await DB.prepare("UPDATE keywords SET cluster_id=?, intent=?, updated_at=? WHERE id=?").bind(cl.id, cl.intent || inferIntent(kw.term), now, kw.id).run();
    assigned++;
  }
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(), user.id, 'keywords.auto_cluster', 'website:'+site.id, JSON.stringify({createdClusters, assigned, totalKeywords: keywords.length})).run();
  return c.json({ ok:true, site: site.name, createdClusters, assigned, totalKeywords: keywords.length, note:'Deterministic heuristic clustering from real keyword terms (no fake external data).' });
});
clusterRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM keyword_clusters ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM keyword_clusters").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
clusterRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM keyword_clusters WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Cluster not found" }, 404);
  return c.json(r);
});
clusterRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO keyword_clusters (id,website_id,name,intent,created_at) VALUES (?,?,?,?,?)").bind(id, p.data.website_id, p.data.name, p.data.intent, now).run();
  return c.json(await DB.prepare("SELECT * FROM keyword_clusters WHERE id=?").bind(id).first(), 201);
});
clusterRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM keyword_clusters WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const f: string[] = []; const v: unknown[] = []; const d = p.data;
  if (d.website_id!==undefined){f.push("website_id=?");v.push(d.website_id);}
  if (d.name!==undefined){f.push("name=?");v.push(d.name);}
  if (d.intent!==undefined){f.push("intent=?");v.push(d.intent);}
  await DB.prepare(`UPDATE keyword_clusters SET ${f.join(",")} WHERE id=?`).bind(...v, c.req.param("id")).run();
  return c.json(await DB.prepare("SELECT * FROM keyword_clusters WHERE id=?").bind(c.req.param("id")).first());
});
clusterRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM keyword_clusters WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM keyword_clusters WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
