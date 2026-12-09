import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
import { executeAutomationJob } from "./automation-jobs";
export const automationRunRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ job_id: z.string().min(1).max(100), status: z.enum(["idle","scheduled","running","completed","failed","cancelled"]), output_summary: z.string().optional().nullable(), error_message: z.string().optional().nullable() });
automationRunRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM automation_runs ORDER BY started_at DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM automation_runs").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
automationRunRoutes.get("/:id", uuidParam, async (c) => {
  const { DB } = c.env; const r = await DB.prepare("SELECT * FROM automation_runs WHERE id=?").bind(c.req.param("id")).first();
  if (!r) return c.json({ error:"not_found", message:"Automation run not found" }, 404);
  return c.json(r);
});
automationRunRoutes.get("/job/:jobId", async (c) => {
  const { DB } = c.env; const rows = await DB.prepare("SELECT * FROM automation_runs WHERE job_id=? ORDER BY started_at DESC LIMIT 50").bind(c.req.param("jobId")).all();
  return c.json({ items: rows.results, total: rows.results.length, page: 1, pageSize: rows.results.length });
});

automationRunRoutes.post("/:id/retry", uuidParam, async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const { DB } = c.env;
  const run = await DB.prepare("SELECT * FROM automation_runs WHERE id=?").bind(c.req.param("id")).first<any>();
  if (!run) return c.json({ error:"not_found", message:"Automation run not found" }, 404);
  const job = await DB.prepare("SELECT * FROM automation_jobs WHERE id=?").bind(run.job_id).first<any>();
  if (!job) return c.json({ error:"not_found", message:"Automation job not found" }, 404);
  try {
    const result = await executeAutomationJob(c.env, job, user.id);
    return c.json({ ...result, retried_run_id: run.id });
  } catch(e:any) {
    return c.json({ error:"job_failed", message:String(e?.message || e) }, 500);
  }
});
automationRunRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO automation_runs (id,job_id,status,started_at,finished_at,output_summary,error_message) VALUES (?,?,?,?,?,?,?)")
    .bind(id, p.data.job_id, p.data.status, now, p.data.status!=="running"?now:null, p.data.output_summary??null, p.data.error_message??null).run();
  await DB.prepare("UPDATE automation_jobs SET status=?, updated_at=? WHERE id=?").bind(p.data.status, now, p.data.job_id).run();
  return c.json(await DB.prepare("SELECT * FROM automation_runs WHERE id=?").bind(id).first(), 201);
});
automationRunRoutes.delete("/:id", uuidParam, async (c) => {
  const { DB } = c.env; if (!await DB.prepare("SELECT id FROM automation_runs WHERE id=?").bind(c.req.param("id")).first()) return c.json({ error:"not_found" }, 404);
  await DB.prepare("DELETE FROM automation_runs WHERE id=?").bind(c.req.param("id")).run();
  return c.json({ ok: true });
});
