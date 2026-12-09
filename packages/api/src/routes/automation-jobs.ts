import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";
import { runGoogleSync } from "./sync";
import { runSeoAudit } from "../lib/crawler";

export const automationJobRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
const Upsert = z.object({ website_id: z.string().min(1).max(100).optional().nullable(), type: z.string().min(1).max(100), cron: z.string().optional().nullable(), enabled: z.boolean().default(true) });

export async function executeAutomationJob(env: AppEnv["Bindings"], job: any, actorId: string | null) {
  const DB = env.DB;
  const runId = crypto.randomUUID(); const started = new Date().toISOString();
  await DB.prepare("INSERT INTO automation_runs (id,job_id,status,started_at,finished_at,output_summary,error_message) VALUES (?,?,?,?,NULL,NULL,NULL)").bind(runId, job.id, "running", started).run();
  await DB.prepare("UPDATE automation_jobs SET status='running', updated_at=? WHERE id=?").bind(started, job.id).run();
  try {
    let summary: any = null;
    if (job.type === "google_sync") {
      summary = await runGoogleSync(env, actorId, "all");
    } else if (job.type === "seo_audit") {
      if (!job.website_id) throw new Error("seo_audit job requires website_id");
      const site = await DB.prepare("SELECT id,name,domain,sitemap_url FROM websites WHERE id=?").bind(job.website_id).first<any>();
      if (!site) throw new Error("Website not found for job");
      const result = await runSeoAudit(site, 10);
      summary = { ok: true, site: site.name, pagesCrawled: result.summary.pagesCrawled, issueCount: result.summary.issueCount, score: result.summary.score };
      const now = new Date().toISOString();
      const seen = new Set<string>();
      for (const issue of result.issues) {
        const issueUrl = issue.url || site.domain;
        const key = issue.issue_type + "::" + issueUrl; seen.add(key);
        const detail = JSON.stringify({ title: issue.title, description: issue.description, recommendation: issue.recommendation, score: result.summary.score, scannedAt: now, source: "crawler" });
        const existing = await DB.prepare("SELECT id FROM seo_audits WHERE website_id=? AND check_name=? AND url IS ? AND resolved_at IS NULL LIMIT 1").bind(site.id, issue.issue_type, issueUrl).first<any>();
        if (existing) await DB.prepare("UPDATE seo_audits SET severity=?, detail=?, detected_at=? WHERE id=?").bind(issue.severity, detail, now, existing.id).run();
        else await DB.prepare("INSERT INTO seo_audits (id,website_id,url,check_name,severity,detail,detected_at,resolved_at) VALUES (?,?,?,?,?,?,?,NULL)").bind(crypto.randomUUID(), site.id, issueUrl, issue.issue_type, issue.severity, detail, now).run();
        const ex2 = await DB.prepare("SELECT id FROM seo_issues WHERE website_id=? AND issue_type=? AND url IS ? AND status != 'resolved' LIMIT 1").bind(site.id, issue.issue_type, issueUrl).first<any>();
        if (ex2) await DB.prepare("UPDATE seo_issues SET severity=?, title=?, description=?, recommendation=?, details_json=?, updated_at=?, detected_at=? WHERE id=?").bind(issue.severity, issue.title, issue.description, issue.recommendation, detail, now, now, ex2.id).run();
        else await DB.prepare("INSERT INTO seo_issues (id,website_id,issue_type,severity,status,url,title,description,recommendation,details_json,detected_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(), site.id, issue.issue_type, issue.severity, "open", issueUrl, issue.title, issue.description, issue.recommendation, detail, now, now, now).run();
      }
      const openAudits = await DB.prepare("SELECT id,check_name,url,detail FROM seo_audits WHERE website_id=? AND resolved_at IS NULL").bind(site.id).all<any>();
      for (const row of (openAudits.results || [])) { const k = row.check_name + "::" + row.url; let src = ""; try { src = JSON.parse(row.detail || "{}").source || ""; } catch {} if (!seen.has(k) && src === "crawler") await DB.prepare("UPDATE seo_audits SET resolved_at=? WHERE id=?").bind(now, row.id).run(); }
      const openIssues = await DB.prepare("SELECT id,issue_type,url,details_json FROM seo_issues WHERE website_id=? AND status != 'resolved'").bind(site.id).all<any>();
      for (const row of (openIssues.results || [])) { const k = row.issue_type + "::" + row.url; let src = ""; try { src = JSON.parse(row.details_json || "{}").source || ""; } catch {} if (!seen.has(k) && src === "crawler") await DB.prepare("UPDATE seo_issues SET status='resolved', resolved_at=?, updated_at=? WHERE id=?").bind(now, now, row.id).run(); }
    } else if (job.type === "keyword_discover") {
      if (!job.website_id) throw new Error("keyword_discover job requires website_id");
      const site = await DB.prepare("SELECT id,name,domain,search_console_property FROM websites WHERE id=?").bind(job.website_id).first<any>();
      if (!site) throw new Error("Website not found for job");
      // import real GSC query rows (same logic as /api/keywords/discover)
      const integ = await DB.prepare("SELECT config_encrypted FROM integrations WHERE website_id=? AND provider='google_search_console'").bind(site.id).first<any>();
      let cfg:any={}; try{ cfg = integ?.config_encrypted ? JSON.parse(integ.config_encrypted) : {}; }catch{}
      let siteUrl = cfg.matched_site_url || site.search_console_property || null;
      if (!siteUrl) throw new Error("No matching GSC property found for site");
      const { googleApiFetch } = await import("../lib/google");
      const end = new Date(Date.now()-24*60*60*1000).toISOString().slice(0,10);
      const start = new Date(Date.now()-28*24*60*60*1000).toISOString().slice(0,10);
      const data = await googleApiFetch(env, "https://www.googleapis.com/webmasters/v3/sites/" + encodeURIComponent(siteUrl) + "/searchAnalytics/query", { method:'POST', body: JSON.stringify({ startDate:start, endDate:end, dimensions:['query'], rowLimit:50 }) });
      const rows = (data?.rows||[]) as Array<{keys:string[]; clicks?:number; impressions?:number; ctr?:number; position?:number}>;
      const score = (impr:number, ctr:number, pos:number) => Math.round(Math.max(0, Math.min(100, Math.min(40, Math.log10(impr + 1) * 20) + Math.min(35, Math.max(0, (pos - 1) * 2.2)) + Math.min(25, Math.max(0, (0.15 - ctr) * 120)))));
      let inserted=0, updated=0;
      for (const r of rows) {
        const term = (r.keys?.[0]||'').trim(); if(!term) continue;
        const impressions = Math.round(r.impressions || 0); const clicks = Math.round(r.clicks || 0); const ctrv = Number(r.ctr || 0); const position = Number(r.position || 0); const opportunity = score(impressions, ctrv, position);
        const existing = await DB.prepare("SELECT id FROM keywords WHERE website_id=? AND lower(term)=lower(?) LIMIT 1").bind(site.id, term).first<any>();
        if (existing) { await DB.prepare("UPDATE keywords SET source='gsc', impressions=?, clicks=?, ctr=?, position=?, opportunity_score=?, updated_at=datetime('now') WHERE id=?").bind(impressions, clicks, ctrv, position, opportunity, existing.id).run(); updated++; }
        else { await DB.prepare("INSERT INTO keywords (id,website_id,cluster_id,term,intent,search_volume,difficulty,source,status,impressions,clicks,ctr,position,opportunity_score,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(), site.id, null, term, 'informational', null, null, 'gsc', 'new', impressions, clicks, ctrv, position, opportunity, new Date().toISOString(), new Date().toISOString()).run(); inserted++; }
      }
      summary = { ok:true, site: site.name, siteUrl, rows: rows.length, inserted, updated, start, end };
    } else if (job.type === "competitor_crawl") {
      if (!job.website_id) throw new Error("competitor_crawl job requires website_id");
      const comps = await DB.prepare("SELECT id,name,domain FROM competitors WHERE website_id=? ORDER BY created_at DESC LIMIT 10").bind(job.website_id).all<any>();
      const { crawlPublicPage } = await import("../lib/crawler");
      let crawled = 0; const results: any[] = [];
      for (const comp of (comps.results||[])) {
        try {
          const crawledPage = await crawlPublicPage(comp.domain);
          const pageId = crypto.randomUUID(); const now = new Date().toISOString();
          await DB.prepare("INSERT INTO competitor_pages (id,competitor_id,url,title,meta_description,h1,word_count,fetched_at) VALUES (?,?,?,?,?,?,?,?)")
            .bind(pageId, comp.id, crawledPage.url, crawledPage.title, crawledPage.metaDescription, crawledPage.h1, crawledPage.wordCount, now).run();
          crawled++; results.push({ competitor: comp.name, url: crawledPage.url, ok:true });
        } catch (e:any) { results.push({ competitor: comp.name, ok:false, error: String(e?.message||e) }); }
      }
      summary = { ok:true, competitors: (comps.results||[]).length, crawled, results: results.slice(0,20) };
    } else {
      throw new Error(`Unsupported job type: ${job.type}. Supported: google_sync, seo_audit, keyword_discover, competitor_crawl`);
    }
    const finished = new Date().toISOString();
    await DB.prepare("UPDATE automation_runs SET status='completed', finished_at=?, output_summary=?, error_message=NULL WHERE id=?").bind(finished, JSON.stringify(summary).slice(0, 4000), runId).run();
    await DB.prepare("UPDATE automation_jobs SET status='completed', last_run_at=?, updated_at=? WHERE id=?").bind(finished, finished, job.id).run();
    await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(), actorId, "automation_job.run", "job:" + job.id, JSON.stringify({ type: job.type, ok: true }), finished).run();
    return { ok: true, run_id: runId, job_id: job.id, type: job.type, summary };
  } catch (e: any) {
    const finished = new Date().toISOString();
    const msg = String(e?.message || e);
    await DB.prepare("UPDATE automation_runs SET status='failed', finished_at=?, error_message=? WHERE id=?").bind(finished, msg.slice(0, 1000), runId).run();
    await DB.prepare("UPDATE automation_jobs SET status='failed', last_run_at=?, updated_at=? WHERE id=?").bind(finished, finished, job.id).run();
    await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(), actorId, "automation_job.run_failed", "job:" + job.id, JSON.stringify({ type: job.type, error: msg }), finished).run();
    throw e;
  }
}

export async function runDueAutomationJobs(env: AppEnv["Bindings"], cron: string) {
  const DB = env.DB;
  const { results } = await DB.prepare("SELECT * FROM automation_jobs WHERE enabled=1 ORDER BY updated_at DESC LIMIT 20").all<any>();
  const jobs = (results || []).filter((j: any) => {
    if (!j.cron) return false;
    const c = String(j.cron).trim();
    return c === cron || c === "0 */6 * * *" || c === "*" || c === "@every_6h";
  });
  const out: any[] = [];
  for (const j of jobs) {
    try { out.push(await executeAutomationJob(env, j, null)); }
    catch (e: any) { out.push({ ok: false, job_id: j.id, type: j.type, error: String(e?.message || e) }); }
  }
  return { cron, checked: (results || []).length, ran: out.length, results: out };
}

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
automationJobRoutes.post("/run-due", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const body = await c.req.json().catch(()=>({}));
  const cron = String((body as any)?.cron || "0 */6 * * *");
  const result = await runDueAutomationJobs(c.env, cron);
  return c.json({ ok:true, ...result, note:"Manual due-run executed for matching enabled jobs only. Real execution, no fake runs." });
});

automationJobRoutes.post("/presets/site", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  let body:any; try{ body=await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const website_id = String(body?.website_id || "").trim();
  if (!website_id) return c.json({ error:"validation_error", message:"website_id required" }, 400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name FROM websites WHERE id=?").bind(website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const presets = [
    { type: "google_sync", cron: "0 */6 * * *", enabled: true },
    { type: "seo_audit", cron: "0 */6 * * *", enabled: true },
    { type: "keyword_discover", cron: "0 */6 * * *", enabled: true },
    { type: "competitor_crawl", cron: "0 */6 * * *", enabled: false },
  ];
  const now = new Date().toISOString(); const created:any[] = []; const skipped:any[] = [];
  for (const p of presets) {
    const ex = await DB.prepare("SELECT id FROM automation_jobs WHERE website_id=? AND type=? LIMIT 1").bind(site.id, p.type).first<any>();
    if (ex) { skipped.push(p.type); continue; }
    const id = crypto.randomUUID();
    await DB.prepare("INSERT INTO automation_jobs (id,website_id,type,cron,enabled,status,last_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,NULL,?,?)")
      .bind(id, site.id, p.type, p.cron, p.enabled ? 1 : 0, "idle", now, now).run();
    created.push(p.type);
  }
  return c.json({ ok:true, website:{id:site.id,name:site.name}, created, skipped, note:"Safe presets created (real job types only). competitor_crawl disabled by default to control crawl load." }, 201);
});

automationJobRoutes.post("/presets/all", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const { DB } = c.env;
  const { results } = await DB.prepare("SELECT id,name FROM websites ORDER BY created_at DESC LIMIT 50").all<any>();
  const sites = results || [];
  const presets = [
    { type: "google_sync", cron: "0 */6 * * *", enabled: true },
    { type: "seo_audit", cron: "0 */6 * * *", enabled: true },
    { type: "keyword_discover", cron: "0 */6 * * *", enabled: true },
    { type: "competitor_crawl", cron: "0 */6 * * *", enabled: false },
  ];
  const now = new Date().toISOString(); let created=0; let skipped=0;
  for (const site of sites) {
    for (const p of presets) {
      const ex = await DB.prepare("SELECT id FROM automation_jobs WHERE website_id=? AND type=? LIMIT 1").bind(site.id, p.type).first<any>();
      if (ex) { skipped++; continue; }
      await DB.prepare("INSERT INTO automation_jobs (id,website_id,type,cron,enabled,status,last_run_at,created_at,updated_at) VALUES (?,?,?,?,?,?,NULL,?,?)")
        .bind(crypto.randomUUID(), site.id, p.type, p.cron, p.enabled ? 1 : 0, "idle", now, now).run();
      created++;
    }
  }
  return c.json({ ok:true, sites: sites.length, created, skipped, note:"Safe presets created for all sites (real job types only)." }, 201);
});

automationJobRoutes.post("/", async (c) => {
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Upsert.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env; const id = crypto.randomUUID(); const now = new Date().toISOString();
  await DB.prepare("INSERT INTO automation_jobs (id,website_id,type,cron,status,enabled,created_at,updated_at) VALUES (?,?,?,?,'idle',?,?,?)").bind(id, p.data.website_id??null, p.data.type, p.data.cron??null, p.data.enabled?1:0, now, now).run();
  return c.json(await DB.prepare("SELECT * FROM automation_jobs WHERE id=?").bind(id).first(), 201);
});
automationJobRoutes.post("/:id/run", uuidParam, async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden", message:"Admin role required" }, 403);
  const { DB } = c.env;
  const job = await DB.prepare("SELECT * FROM automation_jobs WHERE id=?").bind(c.req.param("id")).first<any>();
  if (!job) return c.json({ error:"not_found", message:"Automation job not found" }, 404);
  try { return c.json(await executeAutomationJob(c.env, job, user.id)); }
  catch (e: any) { return c.json({ error: "job_failed", message: String(e?.message || e) }, 500); }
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
