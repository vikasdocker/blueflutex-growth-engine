import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
import { generateWithZynx } from "../lib/zynx";

export const contentGenerateRoutes = new Hono<AppEnv>();

const GenBody = z.object({ idea_id: z.string().min(1).max(100) });

contentGenerateRoutes.post("/", async (c) => {
  const user = c.get("user");
  if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error: "forbidden", message: "Admin role required" }, 403);
  let body: any; try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const p = GenBody.safeParse(body);
  if (!p.success) return c.json({ error: "validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env;
  const idea = await DB.prepare("SELECT * FROM content_ideas WHERE id=?").bind(p.data.idea_id).first<any>();
  if (!idea) return c.json({ error: "not_found", message: "Content idea not found" }, 404);
  const site = await DB.prepare("SELECT * FROM websites WHERE id=?").bind(idea.website_id).first<any>();
  if (!site) return c.json({ error: "not_found", message: "Website not found" }, 404);
  const kw = idea.keyword_id ? await DB.prepare("SELECT * FROM keywords WHERE id=?").bind(idea.keyword_id).first<any>() : null;
  const comps = await DB.prepare("SELECT c.name,c.domain,p.title,p.url,p.meta_description,p.word_count FROM competitors c LEFT JOIN competitor_pages p ON p.competitor_id=c.id WHERE c.website_id=? ORDER BY p.fetched_at DESC LIMIT 5").bind(site.id).all<any>();
  const compLines = (comps.results || []).filter((r: any) => r.title || r.url).map((r: any) => "- " + r.name + " (" + r.domain + "): " + (r.title || "") + " | " + (r.url || "") + " | meta: " + (r.meta_description || "") + " | words: " + (r.word_count ?? "n/a")).slice(0, 5);
  const facts = [
    "Website: " + site.name + " (" + site.domain + ")",
    kw ? "Primary keyword (real GSC): " + kw.term : "Primary topic: " + idea.title,
    kw ? "Real GSC metrics (last imported): impressions=" + (kw.impressions ?? "n/a") + ", clicks=" + (kw.clicks ?? "n/a") + ", ctr=" + (kw.ctr ?? "n/a") + ", avg_position=" + (kw.position ?? "n/a") + ", opportunity_score=" + (kw.opportunity_score ?? "n/a") + " (heuristic)" : "No keyword metrics linked.",
    "Intent: " + idea.intent,
    "Idea description: " + (idea.description || ""),
    compLines.length ? "Competitor page samples (real crawled):\n" + compLines.join("\n") : "No competitor crawl data available.",
  ].join("\n");
  const prompt = [
    { role: "system" as const, content: "You are an SEO content strategist. Write factual, helpful markdown. Do NOT invent analytics numbers, rankings, or claims not supported by provided facts. If data is missing, say not available. Output clean markdown only." },
    { role: "user" as const, content: "Create an SEO content draft using ONLY these real facts.\n\nREAL FACTS:\n" + facts + "\n\nREQUIREMENTS:\n- Return markdown.\n- Start with a single H1.\n- Include: Meta Title suggestion, Meta Description suggestion (<=160 chars), Target keyword, Search intent, Brief outline, then full draft sections.\n- Include FAQ section (3-5 Q&As).\n- Include internal link suggestions as onsite slug/anchor suggestions for " + site.domain + " (no fake URLs).\n- Include a short Data basis section listing which real metrics were used and stating No fabricated metrics." }
  ];
  let ai;
  try {
    ai = await generateWithZynx(prompt, { baseUrl: (c.env as any).ZYNX_API_URL || "https://zynx.blueflutex.in", model: (c.env as any).ZYNX_MODEL || undefined, timeoutMs: 45000 });
  } catch (e: any) {
    return c.json({ error: "ai_generation_failed", message: String(e?.message || e) }, 502);
  }
  const title = idea.title;
  const slug = String(title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "draft";
  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const seoDescription = String(idea.description || kw?.term || title).slice(0, 155);
  const targetKeywords = kw?.term ? [kw.term] : [];
  const qualityChecks = { source: "zynx_ai", model: ai.model, generated_from: "real_gsc_keyword_idea", idea_id: idea.id, keyword_id: idea.keyword_id || null, no_fake_metrics: true, reasoning_chars: ai.reasoningChars };
  await DB.prepare("INSERT INTO content_documents (id,website_id,cluster_id,title,seo_title,seo_description,slug,status,body_md,target_keywords,quality_score,quality_checks,publish_url,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, site.id, idea.cluster_id ?? null, title, title, seoDescription, slug, "draft", ai.content, JSON.stringify(targetKeywords), null, JSON.stringify(qualityChecks), null, now, now).run();
  await DB.prepare("INSERT INTO content_versions (id,content_document_id,version,title,body_md,change_note,created_by,created_at) VALUES (?,?,1,?,?,?,?,?)").bind(crypto.randomUUID(), id, title, ai.content, "AI draft generated via Zynx", user.id, now).run();
  await DB.prepare("UPDATE content_ideas SET status='draft' WHERE id=?").bind(idea.id).run();
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,?)").bind(crypto.randomUUID(), user.id, "content.generate_ai_draft", "content_document:" + id, JSON.stringify({ idea_id: idea.id, keyword_id: idea.keyword_id || null, model: ai.model }), now).run();
  const doc = await DB.prepare("SELECT * FROM content_documents WHERE id=?").bind(id).first();
  return c.json({ ok: true, document: doc, model: ai.model, note: "AI draft generated via Zynx using real stored keyword/competitor facts. Review before publishing." }, 201);
});

export default contentGenerateRoutes;
