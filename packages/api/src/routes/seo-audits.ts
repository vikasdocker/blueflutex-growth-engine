import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
import { runSeoAudit } from "../lib/crawler";
export const seoAuditRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), url: z.string().min(1).max(1000), check_name: z.string().min(1).max(255), severity: z.enum(["info","warning","error","critical"]), detail: z.string().optional().nullable(), resolved: z.boolean().default(false) });
const RunBody = z.object({ website_id: z.string().min(1).max(100), max_pages: z.coerce.number().int().min(1).max(25).default(10) });
seoAuditRoutes.post("/run", async (c) => {
  const user = c.get("user");
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const { DB } = c.env;
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = RunBody.safeParse(body); if (!p.success) return c.json({ error:"validation_error", message: "Invalid request body", issues: p.error.flatten().fieldErrors }, 400);
  const site = await DB.prepare("SELECT id,name,domain,sitemap_url FROM websites WHERE id=?").bind(p.data.website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  try {
    const result = await runSeoAudit(site, p.data.max_pages);
    const now = new Date().toISOString();
    const seen = new Set<string>();
    for (const issue of result.issues) {
      const issueUrl = issue.url || site.domain;
      const key = issue.issue_type + "::" + issueUrl;
      seen.add(key);
      const detail = JSON.stringify({ title: issue.title, description: issue.description, recommendation: issue.recommendation, score: result.summary.score, scannedAt: now, source: "crawler" });
      const existing = await DB.prepare("SELECT id FROM seo_audits WHERE website_id=? AND check_name=? AND url IS ? AND resolved_at IS NULL LIMIT 1").bind(site.id, issue.issue_type, issueUrl).first<any>();
      if (existing) await DB.prepare("UPDATE seo_audits SET severity=?, detail=?, detected_at=? WHERE id=?").bind(issue.severity, detail, now, existing.id).run();
      else await DB.prepare("INSERT INTO seo_audits (id,website_id,url,check_name,severity,detail,detected_at,resolved_at) VALUES (?,?,?,?,?,?,?,NULL)").bind(crypto.randomUUID(), site.id, issueUrl, issue.issue_type, issue.severity, detail, now).run();

      const ex2 = await DB.prepare("SELECT id FROM seo_issues WHERE website_id=? AND issue_type=? AND url IS ? AND status != 'resolved' LIMIT 1").bind(site.id, issue.issue_type, issueUrl).first<any>();
      if (ex2) await DB.prepare("UPDATE seo_issues SET severity=?, title=?, description=?, recommendation=?, details_json=?, updated_at=?, detected_at=? WHERE id=?").bind(issue.severity, issue.title, issue.description, issue.recommendation, detail, now, now, ex2.id).run();
      else await DB.prepare("INSERT INTO seo_issues (id,website_id,issue_type,severity,status,url,title,description,recommendation,details_json,detected_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(), site.id, issue.issue_type, issue.severity, 'open', issueUrl, issue.title, issue.description, issue.recommendation, detail, now, now, now).run();
    }
    // Resolve crawler-managed open issues not seen in this scan.
    const openAudits = await DB.prepare("SELECT id,check_name,url,detail FROM seo_audits WHERE website_id=? AND resolved_at IS NULL").bind(site.id).all<any>();
    for (const row of (openAudits.results||[])) {
      const k = row.check_name + "::" + row.url;
      let src = ""; try { src = JSON.parse(row.detail||"{}").source || ""; } catch {}
      if (!seen.has(k) && src === "crawler") await DB.prepare("UPDATE seo_audits SET resolved_at=? WHERE id=?").bind(now, row.id).run();
    }
    const openIssues = await DB.prepare("SELECT id,issue_type,url,details_json FROM seo_issues WHERE website_id=? AND status != 'resolved'").bind(site.id).all<any>();
    for (const row of (openIssues.results||[])) {
      const k = row.issue_type + "::" + row.url;
      let src = ""; try { src = JSON.parse(row.details_json||"{}").source || ""; } catch {}
      if (!seen.has(k) && src === "crawler") await DB.prepare("UPDATE seo_issues SET status='resolved', resolved_at=?, updated_at=? WHERE id=?").bind(now, now, row.id).run();
    }
    await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), c.get("user")?.id ?? null, "seo_audit.run", "website:" + site.id, JSON.stringify({ pagesCrawled: result.summary.pagesCrawled, issueCount: result.summary.issueCount, score: result.summary.score, actorEmail: c.get("user")?.email ?? null }), now).run();
    return c.json({ ok: true, summary: result.summary, issues: result.issues, pages: result.pages });
  } catch (e: any) {
    return c.json({ error:"audit_failed", message: String(e?.message || e) }, 500);
  }
});
seoAuditRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM seo_audits ORDER BY detected_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM seo_audits").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
seoAuditRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM seo_audits WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"SEO audit finding not found" }, 404);
  return c.json(r);
});
seoAuditRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO seo_audits (id,website_id,url,check_name,severity,detail,detected_at,resolved_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id, p.data.website_id, p.data.url, p.data.check_name, p.data.severity, p.data.detail??null, now, p.data.resolved ? now : null).run();
  return c.json(await DB.prepare("SELECT * FROM seo_audits WHERE id=?").bind(id).first(), 201);
});
seoAuditRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM seo_audits WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  const f: string[] = []; const v: unknown[] = []; const d = p.data;
  if (d.website_id!==undefined){f.push("website_id=?");v.push(d.website_id);}
  if (d.url!==undefined){f.push("url=?");v.push(d.url);}
  if (d.check_name!==undefined){f.push("check_name=?");v.push(d.check_name);}
  if (d.severity!==undefined){f.push("severity=?");v.push(d.severity);}
  if (d.detail!==undefined){f.push("detail=?");v.push(d.detail??null);}
  if (d.resolved===true && (await DB.prepare("SELECT resolved_at FROM seo_audits WHERE id=?").bind(c.req.param("id")).first() as any)?.resolved_at===null){f.push("resolved_at=?");v.push(new Date().toISOString());}
  if (d.resolved===false){f.push("resolved_at=?");v.push(null);}
  await DB.prepare(`UPDATE seo_audits SET ${f.join(",")} WHERE id=?`).bind(...v, c.req.param("id")).run();
  return c.json(await DB.prepare("SELECT * FROM seo_audits WHERE id=?").bind(c.req.param("id")).first());
});
seoAuditRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM seo_audits WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM seo_audits WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
