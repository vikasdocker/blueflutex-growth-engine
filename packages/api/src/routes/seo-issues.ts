import { Hono } from "hono";
import type { AppEnv } from "../types";
import { uuidParam, validate } from "../middleware/validate";
import { SeoIssueUpsert } from "@blueflutex/shared";
import { z } from "zod";
export const seoIssueRoutes = new Hono<AppEnv>();
const Query = z.object({ page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().positive().max(100).default(20), website_id: z.string().optional(), status: z.string().optional(), severity: z.string().optional() });
seoIssueRoutes.get("/", async (c) => {
  const q = Query.safeParse(Object.fromEntries(new URL(c.req.url).searchParams)); if (!q.success) return c.json({ error: "Invalid query", issues: q.error.issues }, 400);
  const { page, pageSize, website_id, status, severity } = q.data; const offset = (page - 1) * pageSize;
  const where: string[] = []; const args: any[] = [];
  if (website_id) { where.push("website_id = ?"); args.push(website_id); }
  if (status) { where.push("status = ?"); args.push(status); }
  if (severity) { where.push("severity = ?"); args.push(severity); }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const [items, breakdown] = await c.env.DB.batch([
    c.env.DB.prepare(`SELECT * FROM seo_issues ${w} ORDER BY detected_at DESC LIMIT ? OFFSET ?`).bind(...args, pageSize, offset),
    c.env.DB.prepare(`SELECT severity, status, COUNT(*) AS count FROM seo_issues ${w} GROUP BY severity, status`).bind(...args),
  ]);
  let total = 0;
  const activeBySeverity: Record<string, number> = {};
  for (const { severity, status, count } of breakdown.results as { severity: string; status: string; count: number }[]) {
    total += count;
    if (status === "open" || status === "in_progress") {
      activeBySeverity[severity] = (activeBySeverity[severity] ?? 0) + count;
    }
  }
  return c.json({ items: items.results ?? [], page, pageSize, total, activeBySeverity });
});
seoIssueRoutes.get("/:id", uuidParam, async (c) => { const row = await c.env.DB.prepare("SELECT * FROM seo_issues WHERE id = ?").bind(c.req.param("id")).first(); if (!row) return c.json({ error: "Not found" }, 404); return c.json(row); });
seoIssueRoutes.post("/", validate(SeoIssueUpsert), async (c) => { const d = (c as any).get("validated") as SeoIssueUpsert; const id = crypto.randomUUID(); await c.env.DB.prepare(`INSERT INTO seo_issues (id,website_id,audit_id,issue_type,severity,status,url,title,description,recommendation,details_json) VALUES (?,?,?,?,?,?,?,?,?,?,?)`).bind(id,d.website_id,d.audit_id??null,d.issue_type,d.severity,d.status,(d.url as any)||null,d.title,d.description??null,d.recommendation??null,d.details_json??"{}").run(); return c.json(await c.env.DB.prepare("SELECT * FROM seo_issues WHERE id=?").bind(id).first(),201); });
seoIssueRoutes.put("/:id", uuidParam, validate(SeoIssueUpsert.partial()), async (c) => { const id=c.req.param("id"); const d=(c as any).get("validated") as Partial<SeoIssueUpsert>; const ex=await c.env.DB.prepare("SELECT id FROM seo_issues WHERE id=?").bind(id).first(); if(!ex) return c.json({error:"Not found"},404); const fields: string[]=[]; const vals:any[]=[]; for (const [k,v] of Object.entries(d)) { fields.push(`${k}=?`); vals.push((v as any) ?? null); } if(!fields.length) return c.json({error:"No fields"},400); fields.push("updated_at=datetime('now')"); if (d.status==='resolved') fields.push("resolved_at=datetime('now')"); await c.env.DB.prepare(`UPDATE seo_issues SET ${fields.join(", ")} WHERE id=?`).bind(...vals,id).run(); return c.json(await c.env.DB.prepare("SELECT * FROM seo_issues WHERE id=?").bind(id).first()); });
seoIssueRoutes.delete("/:id", uuidParam, async (c) => { const id=c.req.param("id"); const ex=await c.env.DB.prepare("SELECT id FROM seo_issues WHERE id=?").bind(id).first(); if(!ex) return c.json({error:"Not found"},404); await c.env.DB.prepare("DELETE FROM seo_issues WHERE id=?").bind(id).run(); return c.json({ok:true}); });
export default seoIssueRoutes;
