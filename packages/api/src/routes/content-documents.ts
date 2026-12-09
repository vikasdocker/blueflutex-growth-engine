import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
export const contentDocumentRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100), cluster_id: z.string().min(1).max(100).optional().nullable(), title: z.string().min(1).max(255), seo_title: z.string().max(255).optional().nullable(), seo_description: z.string().max(320).optional().nullable(), slug: z.string().min(1).max(255), status: z.enum(["idea","draft","review","scheduled","published","archived"]).optional(), body_md: z.string().optional().nullable(), target_keywords: z.array(z.string()).default([]), quality_score: z.coerce.number().int().min(0).max(100).optional().nullable(), quality_checks: z.record(z.unknown()).default({}), publish_url: z.string().url().or(z.literal("")).optional().nullable() });
contentDocumentRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM content_documents ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM content_documents").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
contentDocumentRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Content document not found" }, 404);
  return c.json(r);
});
contentDocumentRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO content_documents (id,website_id,cluster_id,title,seo_title,seo_description,slug,status,body_md,target_keywords,quality_score,quality_checks,publish_url,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, p.data.website_id, p.data.cluster_id??null, p.data.title, p.data.seo_title??null, p.data.seo_description??null, p.data.slug, p.data.status?? "draft", p.data.body_md??null, JSON.stringify(p.data.target_keywords), p.data.quality_score??null, JSON.stringify(p.data.quality_checks), p.data.publish_url??null, now, now).run();
  await DB.prepare("INSERT INTO content_versions (id,content_document_id,version,title,body_md,change_note,created_by,created_at) VALUES (?,?,1,?,?,?,?,?)").bind(crypto.randomUUID(), id, p.data.title, p.data.body_md??null, "Initial version", null, now).run();
  return c.json(await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(id).first(), 201);
});
contentDocumentRoutes.patch("/:id", uuidParam, async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.partial().safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const existing = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(c.req.param("id")).first();
  if (!existing) return c.json({ error:"not_found", message:"Content document not found" }, 404);
  const now = new Date().toISOString(); const f: string[] = []; const v: unknown[] = []; const d = p.data;
  if (d.website_id!==undefined){f.push("website_id=?");v.push(d.website_id);}
  if (d.cluster_id!==undefined){f.push("cluster_id=?");v.push(d.cluster_id??null);}
  if (d.title!==undefined){f.push("title=?");v.push(d.title);}
  if (d.seo_title!==undefined){f.push("seo_title=?");v.push(d.seo_title??null);}
  if (d.seo_description!==undefined){f.push("seo_description=?");v.push(d.seo_description??null);}
  if (d.slug!==undefined){f.push("slug=?");v.push(d.slug);}
  if (d.status!==undefined){f.push("status=?");v.push(d.status);}
  if (d.body_md!==undefined){f.push("body_md=?");v.push(d.body_md??null);}
  if (d.target_keywords!==undefined){f.push("target_keywords=?");v.push(JSON.stringify(d.target_keywords));}
  if (d.quality_score!==undefined){f.push("quality_score=?");v.push(d.quality_score??null);}
  if (d.quality_checks!==undefined){f.push("quality_checks=?");v.push(JSON.stringify(d.quality_checks));}
  if (d.publish_url!==undefined){f.push("publish_url=?");v.push(d.publish_url??null);}
  if (d.status==="published" && (existing as any).published_at===null){f.push("published_at=?");v.push(now);}
  f.push("updated_at=?"); v.push(now, c.req.param("id"));
  await DB.prepare(`UPDATE content_documents SET ${f.join(",")} WHERE id=?`).bind(...v).run();
  if (d.title!==undefined || d.body_md!==undefined){
    const doc: any = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(c.req.param("id")).first()!;
    const latest = await DB.prepare("SELECT MAX(version) as v FROM content_versions WHERE content_document_id=?").bind(doc.id).first();
    const nv = ((latest as any)?.v ?? 0) + 1;
    await DB.prepare("INSERT INTO content_versions (id,content_document_id,version,title,body_md,change_note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(), doc.id, nv, doc.title, doc.body_md, "Update via API", null, now).run();
  }
  return c.json(await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(c.req.param("id")).first());
});
contentDocumentRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM content_documents WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM content_documents WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
