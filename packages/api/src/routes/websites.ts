import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const websiteRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ name: z.string().min(1).max(120), domain: z.string().min(1).max(255), repository_url: z.string().url().or(z.literal("")).optional().nullable(), sitemap_url: z.string().url().or(z.literal("")).optional().nullable(), search_console_property: z.string().min(1).max(255).optional().nullable(), status: z.enum(["active","disabled","pending"]).optional(), publishing_method: z.enum(["manual","github","api"]).optional(), seo_settings: z.record(z.unknown()).default({}) });
websiteRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM websites ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM websites").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
websiteRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const w = await DB.prepare("SELECT * FROM websites WHERE id=?").bind(c.req.param("id")).first();
  if (!w) return c.json({ error:"not_found", message:"Website not found" }, 404);
  return c.json(w);
});
websiteRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  const { seo_settings, ...r } = p.data;
  await DB.prepare("INSERT INTO websites (id,name,domain,repository_url,sitemap_url,search_console_property,status,publishing_method,seo_settings,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, r.name, r.domain, r.repository_url??null, r.sitemap_url??null, r.search_console_property??null, r.status?? "active", r.publishing_method?? "manual", JSON.stringify(seo_settings), now, now).run();
  return c.json(await DB.prepare("SELECT * FROM websites WHERE id=?").bind(id).first(), 201);
});
websiteRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM websites WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const now = new Date().toISOString(); const f: string[] = []; const v: unknown[] = [];
  const d = p.data;
  if (d.name!==undefined){f.push("name=?");v.push(d.name);}
  if (d.domain!==undefined){f.push("domain=?");v.push(d.domain);}
  if (d.repository_url!==undefined){f.push("repository_url=?");v.push(d.repository_url??null);}
  if (d.sitemap_url!==undefined){f.push("sitemap_url=?");v.push(d.sitemap_url??null);}
  if (d.search_console_property!==undefined){f.push("search_console_property=?");v.push(d.search_console_property??null);}
  if (d.status!==undefined){f.push("status=?");v.push(d.status);}
  if (d.publishing_method!==undefined){f.push("publishing_method=?");v.push(d.publishing_method);}
  if (d.seo_settings!==undefined){f.push("seo_settings=?");v.push(JSON.stringify(d.seo_settings));}
  f.push("updated_at=?"); v.push(now, c.req.param("id"));
  await DB.prepare(`UPDATE websites SET ${f.join(",")} WHERE id=?`).bind(...v).run();
  return c.json(await DB.prepare("SELECT * FROM websites WHERE id=?").bind(c.req.param("id")).first());
});
websiteRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM websites WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM websites WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
