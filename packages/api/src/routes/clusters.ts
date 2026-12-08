import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const clusterRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().uuid(), name: z.string().min(1).max(255), intent: z.enum(["informational","transactional","navigational","commercial"]) });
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
