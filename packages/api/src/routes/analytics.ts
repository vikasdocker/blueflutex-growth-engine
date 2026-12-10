import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const analyticsRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), source: z.enum(["gsc","ga4","bing"]), impressions: z.coerce.number().int().nonnegative().optional().nullable(), clicks: z.coerce.number().int().nonnegative().optional().nullable(), ctr: z.coerce.number().optional().nullable(), position: z.coerce.number().optional().nullable(), sessions: z.coerce.number().int().nonnegative().optional().nullable(), indexed_pages: z.coerce.number().int().nonnegative().optional().nullable() });
analyticsRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM analytics_snapshots ORDER BY date DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM analytics_snapshots").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
analyticsRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM analytics_snapshots WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Snapshot not found" }, 404);
  return c.json(r);
});
const TrendDays = z.coerce.number().int().min(1).max(90);
analyticsRoutes.get("/website/:websiteId", async (c) => {
  const { DB } = c.env;
  const websiteId = c.req.param("websiteId");
  const days = c.req.query("days");
  if (days === undefined) {
    const { results } = await DB.prepare("SELECT * FROM analytics_snapshots WHERE website_id=? ORDER BY date DESC LIMIT 100").bind(websiteId).all();
    return c.json({ items: results, total: results.length, page: 1, pageSize: results.length });
  }
  const range = TrendDays.safeParse(days);
  if (!range.success) return c.json({ error: "validation_error", message: "Choose a date range between 1 and 90 days." }, 400);
  const { results } = await DB.prepare("SELECT * FROM analytics_snapshots WHERE website_id=? AND date BETWEEN date('now',?) AND date('now') ORDER BY date,source")
    .bind(websiteId, "-" + (range.data - 1) + " days").all();
  return c.json({ items: results, total: results.length, page: 1, pageSize: results.length });
});
analyticsRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID();
  await DB.prepare("INSERT INTO analytics_snapshots (id,website_id,date,source,impressions,clicks,ctr,position,sessions,indexed_pages,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now')) ON CONFLICT(website_id,date,source) DO UPDATE SET impressions=excluded.impressions, clicks=excluded.clicks, ctr=excluded.ctr, position=excluded.position, sessions=excluded.sessions, indexed_pages=excluded.indexed_pages")
    .bind(id, p.data.website_id, p.data.date, p.data.source, p.data.impressions??null, p.data.clicks??null, p.data.ctr??null, p.data.position??null, p.data.sessions??null, p.data.indexed_pages??null).run();
  const row = await DB.prepare("SELECT * FROM analytics_snapshots WHERE id=?").bind(id).first();
  return c.json(row, 201);
});
analyticsRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM analytics_snapshots WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM analytics_snapshots WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
