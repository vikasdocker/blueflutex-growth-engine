import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const keywordRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().uuid(), cluster_id: z.string().uuid().optional().nullable(), term: z.string().min(1).max(255), intent: z.enum(["informational","transactional","navigational","commercial"]), search_volume: z.number().int().nonnegative().optional().nullable(), difficulty: z.number().int().min(0).max(100).optional().nullable(), source: z.string().min(1).max(100), status: z.enum(["new","validated","in_progress","published","rejected"]).optional() });
keywordRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM keywords ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM keywords").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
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
