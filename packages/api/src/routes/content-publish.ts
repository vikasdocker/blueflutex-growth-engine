import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
import { parseGithubRepo, getGithubToken, publishMarkdownToGithub } from "../lib/github";

export const contentPublishRoutes = new Hono<AppEnv>();
const Body = z.object({ content_document_id: z.string().min(1).max(100) });

contentPublishRoutes.post("/github", async (c) => {
  const user = c.get("user");
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error: "forbidden", message: "Admin role required" }, 403);
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const p = Body.safeParse(body);
  if (!p.success) return c.json({ error: "validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env;
  const doc = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(p.data.content_document_id).first<any>();
  if (!doc) return c.json({ error: "not_found", message: "Content document not found" }, 404);
  const site = await DB.prepare("SELECT * FROM websites WHERE id=?").bind(doc.website_id).first<any>();
  if (!site) return c.json({ error: "not_found", message: "Website not found" }, 404);
  if (!site.repository_url) return c.json({ error: "missing_repo", message: "Website has no repository_url configured. Add repo URL in Website Manager first." }, 400);
  const repo = parseGithubRepo(site.repository_url);
  if (!repo) return c.json({ error: "invalid_repo", message: "Only github.com repository URLs are supported for publishing." }, 400);
  const token = await getGithubToken(c.env as any, site.id);
  if (!token) return c.json({ error: "missing_github_token", message: "No GitHub token configured. Set GITHUB_TOKEN worker secret or GitHub integration token for this site." }, 400);
  const branch = (site.default_branch && String(site.default_branch).trim()) || "main";
  const slug = String(doc.slug || "post").replace(/[^a-z0-9\-\/]/gi, "-").replace(/^-+|-+$/g, "").slice(0, 120) || "post";
  const filePath = "content/seo/" + slug + ".md";
  const fmTitle = String(doc.seo_title || doc.title || slug).replace(/"/g, "'");
  const fmDesc = String(doc.seo_description || "").replace(/"/g, "'").replace(/\n/g, " ");
  const md = "---\n" +
    "title: \"" + fmTitle + "\"\n" +
    "description: \"" + fmDesc + "\"\n" +
    "slug: \"" + slug + "\"\n" +
    "source: blueflutex-growth-engine\n" +
    "generated_at: \"" + new Date().toISOString() + "\"\n" +
    "---\n\n" + String(doc.body_md || "");
  try {
    const result = await publishMarkdownToGithub({ token, owner: repo.owner, repo: repo.repo, branch, path: filePath, content: md, message: "chore(seo): publish " + slug + " via BlueFluteX Growth Engine" });
    const publishUrl = result.html_url || ("https://github.com/" + repo.owner + "/" + repo.repo + "/blob/" + branch + "/" + filePath);
    const now = new Date().toISOString();
    await DB.prepare("UPDATE content_documents SET status='published', publish_url=?, published_at=COALESCE(published_at, ?), updated_at=? WHERE id=?").bind(publishUrl, now, now, doc.id).run();
    const latest = await DB.prepare("SELECT MAX(version) as v FROM content_versions WHERE content_document_id=?").bind(doc.id).first<any>();
    const nv = ((latest?.v ?? 0) + 1);
    await DB.prepare("INSERT INTO content_versions (id,content_document_id,version,title,body_md,change_note,created_by,created_at) VALUES (?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), doc.id, nv, doc.title, doc.body_md, "Published to GitHub " + repo.owner + "/" + repo.repo + "@" + branch + ":" + filePath, user.id, now).run();
    await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), user.id, "content.publish_github", "content_document:" + doc.id, JSON.stringify({ repo: repo.owner + "/" + repo.repo, branch, path: filePath, commit: result.commit_sha }), now).run();
    const updated = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(doc.id).first();
    return c.json({ ok: true, published: true, repository: repo.owner + "/" + repo.repo, branch, path: filePath, publish_url: publishUrl, commit_sha: result.commit_sha, document: updated, note: "Published markdown to GitHub. No fake publish status." });
  } catch (e: any) {
    return c.json({ error: "publish_failed", message: String(e?.message || e) }, 502);
  }
});


contentPublishRoutes.post("/github/check", async (c) => {
  const user = c.get("user");
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error: "forbidden", message: "Admin role required" }, 403);
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const websiteId = String(body?.website_id || "").trim();
  if (!websiteId) return c.json({ error: "validation_error", message: "website_id required" }, 400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT * FROM websites WHERE id=?").bind(websiteId).first<any>();
  if (!site) return c.json({ error: "not_found", message: "Website not found" }, 404);
  if (!site.repository_url) return c.json({ ok:false, ready:false, reason:"missing_repo", message:"Website has no repository_url configured." });
  const repo = parseGithubRepo(site.repository_url);
  if (!repo) return c.json({ ok:false, ready:false, reason:"invalid_repo", message:"Only github.com repository URLs are supported." });
  const token = await getGithubToken(c.env as any, site.id);
  if (!token) return c.json({ ok:false, ready:false, reason:"missing_github_token", message:"No GitHub token configured. Set GITHUB_TOKEN worker secret or save encrypted token in Settings." });
  const branch = (site.default_branch && String(site.default_branch).trim()) || "main";
  const api = "https://api.github.com/repos/" + encodeURIComponent(repo.owner) + "/" + encodeURIComponent(repo.repo);
  const res = await fetch(api, { headers: { "Authorization": "Bearer " + token, "Accept": "application/vnd.github+json", "User-Agent": "BlueFluteX-Growth-Engine" } });
  const data = await res.json<any>().catch(()=>({}));
  if (!res.ok) return c.json({ ok:false, ready:false, reason:"github_api_error", status: res.status, message: String(data?.message || "GitHub API error").slice(0,300), repository: repo.owner + "/" + repo.repo, branch });
  return c.json({ ok:true, ready:true, repository: repo.owner + "/" + repo.repo, branch, repo_private: !!data?.private, permissions: data?.permissions || null, note:"GitHub token can access repo. No content was published." });
});

export default contentPublishRoutes;
