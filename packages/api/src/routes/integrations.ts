import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
import { encryptString } from "../lib/crypto";
export const integrationRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), provider: z.enum(["google_search_console","google_analytics","bing_webmaster","github"]), status: z.enum(["disconnected","connected","error"]).default("disconnected"), config_encrypted: z.string().optional().nullable(), token: z.string().optional().nullable() });
integrationRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM integrations ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM integrations").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
integrationRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM integrations WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Integration not found" }, 404);
  return c.json(r);
});
integrationRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO integrations (id,website_id,provider,status,config_encrypted,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .bind(id, p.data.website_id, p.data.provider, p.data.status, p.data.config_encrypted??null, now, now).run();
  return c.json(await DB.prepare("SELECT * FROM integrations WHERE id=?").bind(id).first(), 201);
});
integrationRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM integrations WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const now = new Date().toISOString(); const f: string[] = []; const v: unknown[] = [];
  const d = p.data;
  if (d.website_id!==undefined){f.push("website_id=?");v.push(d.website_id);}
  if (d.provider!==undefined){f.push("provider=?");v.push(d.provider);}
  if (d.status!==undefined){f.push("status=?");v.push(d.status);}
  if (d.provider === "github" && d.token) {
    const enc = await encryptString((c.env as any).SESSION_SECRET, d.token);
    f.push("config_encrypted=?");v.push(JSON.stringify({ encrypted_token: enc }));
  } else if (d.config_encrypted!==undefined){f.push("config_encrypted=?");v.push(d.config_encrypted??null);}
  f.push("updated_at=?"); v.push(now, c.req.param("id"));
  await DB.prepare(`UPDATE integrations SET ${f.join(",")} WHERE id=?`).bind(...v).run();
  return c.json(await DB.prepare("SELECT * FROM integrations WHERE id=?").bind(c.req.param("id")).first());
});
integrationRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM integrations WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM integrations WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
