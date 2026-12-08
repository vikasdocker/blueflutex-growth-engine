import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const contentIdeaRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().uuid(), cluster_id: z.string().uuid().optional().nullable(), keyword_id: z.string().uuid().optional().nullable(), title: z.string().min(1).max(255), description: z.string().optional().nullable(), intent: z.enum(["informational","transactional","navigational","commercial"]), priority: z.coerce.number().int().min(1).max(5).optional(), status: z.enum(["idea","draft","review","scheduled","published","archived"]).optional() });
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
