import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
import { generateWithZynx } from "../lib/zynx";

export const aiVisibilityRoutes = new Hono<AppEnv>();
const Body = z.object({ website_id: z.string().min(1).max(100), prompts: z.array(z.string().min(3).max(300)).min(1).max(10).optional() });

aiVisibilityRoutes.post("/run", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Body.safeParse(body||{}); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(p.data.website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const host = new URL(site.domain).hostname.replace(/^www\./,'');
  const prompts = p.data.prompts?.length ? p.data.prompts : [
    `What is ${site.name} and what does it do?`,
    `Best tools similar to ${site.name}`,
    `When should someone use ${site.domain}?`
  ];
  const rows:any[] = [];
  for (const prompt of prompts.slice(0,5)) {
    try {
      const ai = await generateWithZynx([
        { role:'system', content:'Answer factually and concisely. If you mention websites, include the full URL when possible.' },
        { role:'user', content: prompt }
      ], { baseUrl: (c.env as any).ZYNX_API_URL || 'https://zynx.blueflutex.in', model: (c.env as any).ZYNX_MODEL || undefined, timeoutMs: 60000 });
      const text = String(ai.content||'');
      const cited = text.toLowerCase().includes(host.toLowerCase()) || text.toLowerCase().includes(site.domain.toLowerCase());
      const urlMatch = text.match(/https?:\/\/[^\s)\]]+/i);
      const citedUrl = cited ? (urlMatch?.[0] || site.domain) : (urlMatch?.[0] || null);
      const id = crypto.randomUUID();
      await DB.prepare("INSERT INTO ai_visibility_runs (id,website_id,provider,model,prompt,response_text,cited,cited_url,sentiment,metadata_json,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'))")
        .bind(id, site.id, 'zynx', ai.model||null, prompt, text.slice(0,8000), cited?1:0, citedUrl, null, JSON.stringify({ host, method:'llm_prompt_check', no_external_ai_api_claim:true })).run();
      rows.push({ id, prompt, cited, cited_url:citedUrl, model:ai.model, excerpt: text.slice(0,280) });
    } catch (e:any) {
      rows.push({ prompt, error:String(e?.message||e) });
    }
  }
  return c.json({ ok:true, site:{id:site.id,name:site.name,domain:site.domain}, rows, note:"Real LLM prompt checks via Zynx. This is not ChatGPT/Perplexity/Gemini API coverage and not a market-share metric; it records whether this model response mentioned/cited the domain." });
});

aiVisibilityRoutes.get("/:websiteId", async (c) => {
  const { DB } = c.env;
  const rows = await DB.prepare("SELECT id,provider,model,prompt,cited,cited_url,created_at,substr(response_text,1,280) as excerpt FROM ai_visibility_runs WHERE website_id=? ORDER BY created_at DESC LIMIT 100").bind(c.req.param("websiteId")).all();
  return c.json({ items: rows.results || [] });
});

export default aiVisibilityRoutes;
