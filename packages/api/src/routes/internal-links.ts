import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";

export const internalLinkRoutes = new Hono<AppEnv>();
const Body = z.object({ website_id: z.string().min(1).max(100), max_pages: z.coerce.number().int().min(1).max(8).default(6) });

const UA = "BlueFluteXGrowthEngineBot/1.0 (+https://seo.blueflutex.in)";
const normUrl = (u:string)=>u.endsWith("/")?u:u+"/";
const sameOrigin = (a:string,b:string)=>{try{return new URL(a).origin===new URL(b).origin}catch{return false}};
const strip=(h:string)=>h.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
async function fetchText(url:string){ const c=new AbortController(); const t=setTimeout(()=>c.abort(),8000); try{ const r=await fetch(url,{headers:{"user-agent":UA,accept:"text/html,application/xml,*/*"},redirect:"follow",signal:c.signal}); return {r,text:await r.text()}; } finally{ clearTimeout(t);} }
function locs(xml:string){ const out:string[]=[]; const re=/<loc>\s*([^<\s]+)\s*<\/loc>/gi; let m:RegExpExecArray|null; while((m=re.exec(xml))) out.push(m[1].trim()); return out; }
async function sitemapUrls(origin:string,sitemapUrl:string|null,limit:number){ const out=new Set<string>(); for(const c of [sitemapUrl, origin+"/sitemap.xml"].filter(Boolean) as string[]){ try{ const {r,text}=await fetchText(c); if(!r.ok) continue; const ls=locs(text); const isIndex=/<sitemapindex/i.test(text); if(isIndex){ for(const k of ls.slice(0,3)){ try{ const r2=await fetchText(k); if(r2.r.ok) for(const l of locs(r2.text)) out.add(l);}catch{} } } else { for(const l of ls) out.add(l);} if(out.size) break; }catch{} } return [...out].filter(u=>sameOrigin(origin,u)).slice(0,limit); }

internalLinkRoutes.post("/suggest", async (c) => {
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Body.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain,sitemap_url FROM websites WHERE id=?").bind(p.data.website_id).first<any>();
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const docs = await DB.prepare("SELECT id,title,slug,status,seo_title,target_keywords FROM content_documents WHERE website_id=? ORDER BY updated_at DESC LIMIT 50").bind(site.id).all<any>();
  const kws = await DB.prepare("SELECT term,opportunity_score,impressions,position FROM keywords WHERE website_id=? ORDER BY COALESCE(opportunity_score,0) DESC, COALESCE(impressions,0) DESC LIMIT 50").bind(site.id).all<any>();
  const origin = new URL(site.domain).origin;
  const urls = await sitemapUrls(origin, site.sitemap_url, p.data.max_pages);
  const targets = urls.length ? urls : [normUrl(site.domain)];
  const pages: any[] = [];
  for (const url of targets.slice(0, p.data.max_pages)) {
    try {
      const {r,text} = await fetchText(url);
      const finalUrl = r.url || url;
      const ct=(r.headers.get("content-type")||"").toLowerCase();
      if (!ct.includes("text/html")) { pages.push({ url: finalUrl, status:r.status, title:null, h1:null }); continue; }
      const tm=text.match(/<title[^>]*>([\s\S]*?)<\/title>/i); const title=tm?strip(tm[1]):null;
      const h1m=text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i); const h1=h1m?strip(h1m[1]):null;
      pages.push({ url: finalUrl, status:r.status, title, h1 });
    } catch (e:any) {
      pages.push({ url, status:0, title:null, h1:null, error:String(e?.message||e) });
    }
  }

  const stop = new Set(["a","an","the","and","or","for","to","of","in","on","by","with","how","what","is","are","from","your","guide","best","vs","practical","online"]);
  const norm = (v:any) => String(v||"").toLowerCase().replace(/[^a-z0-9s-]/g," ").replace(/s+/g," ").trim();
  const toks = (v:any) => norm(v).split(" ").map((x:string)=>x.trim()).filter((x:string)=>x.length>2 && !stop.has(x));
  const overlap = (a:string[], b:string[]) => { const bs=new Set(b); let n=0; for(const t of a) if(bs.has(t)) n++; return n; };
  const scoreMatch = (hay:string, term:string) => {
    const t = norm(term); if (!t || t.length < 3) return {score:0, reason:""};
    const hn = norm(hay);
    if (hn.includes(t)) return {score:100, reason:"exact term match"};
    const A=toks(term), B=toks(hay); if(!A.length||!B.length) return {score:0, reason:""};
    const o = overlap(A,B); const pct = o / Math.max(1, A.length);
    const score = Math.round(pct*100) + Math.min(20,o*10);
    return {score, reason:"token overlap " + o + "/" + A.length};
  };

  const suggestions: any[] = [];
  // Suggest linking from crawled pages to content docs when keyword/title matches
  for (const doc of (docs.results||[])) {
    let targetKeywords: string[] = [];
    try { targetKeywords = JSON.parse((doc as any).target_keywords || "[]"); } catch {}
    const terms = [doc.title, doc.seo_title, ...targetKeywords].filter(Boolean).map(String);
    for (const page of pages) {
      const hay = (page.title || "") + " " + (page.h1 || "") + " " + (page.url || "");
      let best = {score:0, reason:"", term:""};
      for (const t of terms) { const m = scoreMatch(hay, t); if (m.score > best.score) best = { score:m.score, reason:m.reason, term: String(t) }; }
      if (best.score >= 45 && page.url && !String(page.url).includes(String(doc.slug||"___"))) {
        suggestions.push({
          type: "link_to_content_doc",
          source_url: page.url,
          source_title: page.title || page.h1 || page.url,
          target_slug: doc.slug,
          target_title: doc.title,
          suggested_anchor: targetKeywords[0] || doc.title,
          reason: "Source page matches '" + best.term + "' (" + best.reason + ", score " + best.score + ")",
          confidence: best.score >= 100 ? "high" : "medium",
          score: best.score,
        });
      }
    }
  }

  // Suggest keywords that should get a page/link (from real GSC keywords) when no doc exists
  const docText = (docs.results||[]).map((d:any)=>norm((d.title||"")+" "+(d.slug||"")+" "+(d.target_keywords||""))).join(" | ");
  const missingKeywordPages = (kws.results||[]).filter((k:any)=> {
    const t = norm(k.term); return t && !docText.includes(t);
  }).slice(0,20).map((k:any)=>({
    term: k.term,
    opportunity_score: k.opportunity_score,
    impressions: k.impressions,
    position: k.position,
    recommendation: "Create/assign a content page and link it from relevant existing pages.",
  }));

  // dedupe suggestions
  const seen = new Set<string>();
  const deduped = suggestions.filter(s => {
    const key = s.source_url + "->" + s.target_slug + "::" + s.suggested_anchor;
    if (seen.has(key)) return false; seen.add(key); return true;
  }).slice(0, 50);

  return c.json({
    ok: true,
    website: { id: site.id, name: site.name, domain: site.domain },
    summary: {
      pagesScanned: pages.length,
      contentDocsConsidered: (docs.results||[]).length,
      keywordsConsidered: (kws.results||[]).length,
      suggestions: deduped.length,
      missingKeywordPages: missingKeywordPages.length,
      method: "Deterministic match using real crawled page titles/H1/URLs + real content docs/keywords. No AI/fake metrics."
    },
    pages,
    suggestions: deduped,
    missingKeywordPages,
  });
});

export default internalLinkRoutes;
