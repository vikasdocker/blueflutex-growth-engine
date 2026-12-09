import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";

export const contentBriefRoutes = new Hono<AppEnv>();
const Body = z.object({ website_id: z.string().min(1).max(100), term: z.string().min(1).max(200).optional(), keyword_id: z.string().min(1).max(100).optional() });

const stop = new Set(["a","an","the","and","or","for","to","of","in","on","by","with","how","what","is","are","from","your","guide","best","vs","practical","online"]);
const norm = (v:any) => String(v||"").toLowerCase().replace(/[^a-z0-9\s-]/g," ").replace(/\s+/g," ").trim();
const toks = (v:any) => norm(v).split(" ").map((x:string)=>x.trim()).filter((x:string)=>x.length>2 && !stop.has(x));

contentBriefRoutes.post("/generate", async (c) => {
  let body:any; try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = Body.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues:p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(p.data.website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);

  let kw: any = null;
  if (p.data.keyword_id) kw = await DB.prepare("SELECT * FROM keywords WHERE id=? AND website_id=?").bind(p.data.keyword_id, site.id).first<any>();
  if (!kw && p.data.term) kw = await DB.prepare("SELECT * FROM keywords WHERE website_id=? AND lower(term)=lower(?) LIMIT 1").bind(site.id, p.data.term).first<any>();
  const term = String(p.data.term || kw?.term || "").trim();
  if (!term) return c.json({ error:"validation_error", message:"Provide term or keyword_id" }, 400);

  const termTokens = new Set(toks(term));
  const allKws = await DB.prepare("SELECT term,impressions,clicks,ctr,position,opportunity_score,intent,status FROM keywords WHERE website_id=? ORDER BY COALESCE(opportunity_score,0) DESC, COALESCE(impressions,0) DESC LIMIT 200").bind(site.id).all<any>();
  const related = (allKws.results||[]).map((k:any)=>{
    const kt = toks(k.term); const overlap = kt.filter(t=>termTokens.has(t)).length;
    return { ...k, overlap };
  }).filter((k:any)=>k.overlap>0 && norm(k.term)!==norm(term)).sort((a:any,b:any)=>(b.overlap-a.overlap) || ((b.opportunity_score||0)-(a.opportunity_score||0))).slice(0,12);

  const comps = await DB.prepare("SELECT c.name,c.domain FROM competitors WHERE website_id=? ORDER BY created_at DESC LIMIT 10").bind(site.id).all<any>();
  const compIds = (comps.results||[]).map((x:any)=>x.id);
  let pages:any[] = [];
  if (compIds.length) {
    const ph = compIds.map(()=>"?").join(",");
    const res = await DB.prepare(`SELECT competitor_id,url,title,meta_description,h1,word_count FROM competitor_pages WHERE competitor_id IN (${ph}) ORDER BY fetched_at DESC LIMIT 200`).bind(...compIds).all<any>();
    pages = res.results || [];
  }
  const termNorm = norm(term);
  const matchingPages = pages.filter(p => {
    const hay = norm((p.title||"")+" "+(p.meta_description||"")+" "+(p.h1||"")+" "+(p.url||""));
    return hay.includes(termNorm) || toks(term).some(t=>t.length>3 && hay.includes(t));
  }).slice(0,10).map(p => ({ url:p.url, title:p.title, meta_description:p.meta_description, h1:p.h1, word_count:p.word_count }));

  const ownPages = await DB.prepare("SELECT url,title,h1,word_count,status_code FROM competitor_pages WHERE competitor_id IN (SELECT id FROM competitors WHERE website_id=? ) LIMIT 0").bind(site.id).all<any>(); // intentionally none; own pages come from crawl/audit only
  void ownPages;

  const outline = [
    `H1: ${term}`,
    "Intro: answer the query directly; use real product/site context only.",
    `Section: What is / when to use ${term}`,
    "Section: Step-by-step / how it works",
    "Section: Examples / practical tips",
    "FAQ (3-5 questions) based on related real queries",
    "Internal links: link to relevant existing site pages/tools",
  ];
  if (related.length) outline.splice(4,0, "Section: Related queries to cover (" + related.slice(0,5).map((r:any)=>r.term).join(", ") + ")");

  return c.json({
    ok: true,
    website: { id: site.id, name: site.name, domain: site.domain },
    term,
    keyword: kw ? { term: kw.term, impressions: kw.impressions, clicks: kw.clicks, ctr: kw.ctr, position: kw.position, opportunity_score: kw.opportunity_score, intent: kw.intent, source: kw.source } : null,
    relatedKeywords: related.map((r:any)=>({ term:r.term, impressions:r.impressions, position:r.position, opportunity_score:r.opportunity_score, overlap:r.overlap })),
    competitorExamples: matchingPages,
    suggestedOutline: outline,
    notes: [
      "Brief generated from real stored GSC keyword metrics and real crawled competitor pages (when available).",
      "No search volume/difficulty fabricated; no AI claims added.",
      matchingPages.length ? "Competitor examples are real crawled pages matching the term/tokens." : "No matching competitor pages found in stored crawl data; run competitor crawl for better coverage.",
    ],
    method: "Deterministic brief builder (real DB data only)."
  });
});

export default contentBriefRoutes;
