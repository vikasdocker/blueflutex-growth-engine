import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const contentIdeaRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), cluster_id: z.string().min(1).max(100).optional().nullable(), keyword_id: z.string().min(1).max(100).optional().nullable(), title: z.string().min(1).max(255), description: z.string().optional().nullable(), intent: z.enum(["informational","transactional","navigational","commercial"]), priority: z.coerce.number().int().min(1).max(5).optional(), status: z.enum(["idea","draft","review","scheduled","published","archived"]).optional() });

const GenBody = z.object({ website_id: z.string().min(1).max(100), limit: z.coerce.number().int().min(1).max(30).default(10) });
function cap(s:string){ return s.replace(/w/g,c=>c.toUpperCase()).trim(); }
function ideaTitle(term:string,intent:string){
  const t = cap(term);
  if(intent==='commercial') return `${t}: Comparison and Selection Guide`;
  if(intent==='transactional') return `${t}: Landing Page Content Brief`;
  if(intent==='navigational') return `${t}: Brand Navigation Page Brief`;
  return `${t}: Practical Guide`;
}
function priorityFromScore(score:number|null|undefined, impressions:number|null|undefined, position:number|null|undefined){
  const s = Number(score ?? 0);
  const imp = Number(impressions ?? 0);
  const pos = Number(position ?? 999);
  if (s >= 60 || (imp>=50 && pos>10)) return 5;
  if (s >= 35 || imp>=20) return 4;
  if (s >= 15 || imp>=5) return 3;
  return 2;
}
contentIdeaRoutes.post("/generate", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const { DB } = c.env;
  let body:any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = GenBody.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const site = await DB.prepare("SELECT id,name FROM websites WHERE id=?").bind(p.data.website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const { results } = await DB.prepare("SELECT id,term,intent,cluster_id,impressions,clicks,ctr,position,opportunity_score,status FROM keywords WHERE website_id=? AND status != 'rejected' ORDER BY COALESCE(opportunity_score,0) DESC, COALESCE(impressions,0) DESC, COALESCE(position,9999) ASC LIMIT ?").bind(site.id, p.data.limit).all<any>();
  const kws = results || [];
  let created=0, skipped=0;
  const now = new Date().toISOString();
  for (const kw of kws) {
    const existing = await DB.prepare("SELECT id FROM content_ideas WHERE website_id=? AND keyword_id=? LIMIT 1").bind(site.id, kw.id).first<any>();
    if (existing) { skipped++; continue; }
    const title = ideaTitle(kw.term, kw.intent || 'informational');
    const dupTitle = await DB.prepare("SELECT id FROM content_ideas WHERE website_id=? AND lower(title)=lower(?) LIMIT 1").bind(site.id, title).first<any>();
    if (dupTitle) { skipped++; continue; }
    const description = `Source: real GSC keyword data (no fabricated volumes). Term: "${kw.term}". Impressions: ${kw.impressions ?? 'n/a'}, Clicks: ${kw.clicks ?? 'n/a'}, CTR: ${kw.ctr ?? 'n/a'}, Avg position: ${kw.position ?? 'n/a'}, Opportunity score: ${kw.opportunity_score ?? 'n/a'} (transparent heuristic).`;
    const priority = priorityFromScore(kw.opportunity_score, kw.impressions, kw.position);
    await DB.prepare("INSERT INTO content_ideas (id,website_id,cluster_id,keyword_id,title,description,intent,priority,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), site.id, kw.cluster_id ?? null, kw.id, title, description, kw.intent || 'informational', priority, 'idea', now).run();
    created++;
  }
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(), user.id, 'content_ideas.generate', 'website:'+site.id, JSON.stringify({created, skipped, candidates:kws.length})).run();
  return c.json({ ok:true, site:site.name, created, skipped, candidates:kws.length, note:'Ideas generated from real stored GSC keywords/metrics using deterministic templates. No AI/fake data.' });
});
contentIdeaRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM content_ideas ORDER BY priority DESC, created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM content_ideas").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
contentIdeaRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM content_ideas WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Content idea not found" }, 404);
  return c.json(r);
});
contentIdeaRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO content_ideas (id,website_id,cluster_id,keyword_id,title,description,intent,priority,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
    .bind(id, p.data.website_id, p.data.cluster_id??null, p.data.keyword_id??null, p.data.title, p.data.description??null, p.data.intent, p.data.priority??3, p.data.status?? "idea", now).run();
  return c.json(await DB.prepare("SELECT * FROM content_ideas WHERE id=?").bind(id).first(), 201);
});
contentIdeaRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM content_ideas WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const f: string[] = []; const v: unknown[] = []; const d = p.data;
  if (d.website_id!==undefined){f.push("website_id=?");v.push(d.website_id);}
  if (d.cluster_id!==undefined){f.push("cluster_id=?");v.push(d.cluster_id??null);}
  if (d.keyword_id!==undefined){f.push("keyword_id=?");v.push(d.keyword_id??null);}
  if (d.title!==undefined){f.push("title=?");v.push(d.title);}
  if (d.description!==undefined){f.push("description=?");v.push(d.description??null);}
  if (d.intent!==undefined){f.push("intent=?");v.push(d.intent);}
  if (d.priority!==undefined){f.push("priority=?");v.push(d.priority);}
  if (d.status!==undefined){f.push("status=?");v.push(d.status);}
  await DB.prepare(`UPDATE content_ideas SET ${f.join(",")} WHERE id=?`).bind(...v, c.req.param("id")).run();
  return c.json(await DB.prepare("SELECT * FROM content_ideas WHERE id=?").bind(c.req.param("id")).first());
});
contentIdeaRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM content_ideas WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM content_ideas WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
