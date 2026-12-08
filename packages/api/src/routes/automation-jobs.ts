import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const automationJobRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().uuid().optional().nullable(), type: z.string().min(1).max(100), cron: z.string().optional().nullable(), enabled: z.boolean().default(true) });
automationJobRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM automation_jobs ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM automation_jobs").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
automationJobRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM automation_jobs WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Automation job not found" }, 404);
  return c.json(r);
});
automationJobRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO automation_jobs (id,website_id,type,cron,status,enabled,created_at,updated_at) VALUES (?,?,?,?,'idle',?,?,?)").bind(id, p.data.website_id??null, p.data.type, p.data.cron??null, p.data.enabled?1:0, now, now).run();
  return c.json(await DB.prepare("SELECT * FROM automation_jobs WHERE id=?").bind(id).first(), 201);
});
automationJobRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM automation_jobs WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const f: string[] = []; const v: unknown[] = []; const d = p.data;
  if (d.website_id!==undefined){f.push("website_id=?");v.push(d.website_id??null);}
  if (d.type!==undefined){f.push("type=?");v.push(d.type);}
  if (d.cron!==undefined){f.push("cron=?");v.push(d.cron??null);}
  if (d.enabled!==undefined){f.push("enabled=?");v.push(d.enabled?1:0);}
  f.push("updated_at=?"); v.push(new Date().toISOString(), c.req.param("id"));
  await DB.prepare(`UPDATE automation_jobs SET ${f.join(",")} WHERE id=?`).bind(...v).run();
  return c.json(await DB.prepare("SELECT * FROM automation_jobs WHERE id=?").bind(c.req.param("id")).first());
});
automationJobRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM automation_jobs WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM automation_jobs WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
