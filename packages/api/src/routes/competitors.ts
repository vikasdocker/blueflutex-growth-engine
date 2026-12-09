import { Hono } from "hono";
import { z } from "zod";
import { uuidParam } from "../middleware/validate";
import { AppEnv } from "../types";

export const competitorRoutes = new Hono<AppEnv>();
const Upsert = z.object({ website_id: z.string().min(1).max(100), name: z.string().min(1).max(120), domain: z.string().min(1).max(255), sitemap_url: z.string().url().or(z.literal("")).optional().nullable(), notes: z.string().max(1000).optional().nullable() });
const CrawlBody = z.object({ max_pages: z.coerce.number().int().min(1).max(10).default(5) });
const UA = "BlueFluteXGrowthEngineBot/1.0 (+https://seo.blueflutex.in)";
const norm = (u:string)=>u.endsWith("/")?u:u+"/";
const same = (a:string,b:string)=>{try{return new URL(a).origin===new URL(b).origin}catch{return false}};
const abs = (base:string,href:string)=>{try{const u=new URL(href,base); if(!/^https?:$/.test(u.protocol)) return null; u.hash=""; return u.toString()}catch{return null}};
const strip=(h:string)=>h.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
async function fetchText(url:string){ const c=new AbortController(); const t=setTimeout(()=>c.abort(),8000); try{ const r=await fetch(url,{headers:{"user-agent":UA,accept:"text/html,application/xml,*/*"},redirect:"follow",signal:c.signal}); return {r,text:await r.text()}; } finally{ clearTimeout(t);} }
function locs(xml:string){ const out:string[]=[]; const re=/<loc>\s*([^<\s]+)\s*<\/loc>/gi; let m:RegExpExecArray|null; while((m=re.exec(xml))) out.push(m[1].trim()); return out; }
async function sitemapUrls(origin:string,sitemapUrl:string|null,limit:number){ const out=new Set<string>(); for(const c of [sitemapUrl, origin+"/sitemap.xml"].filter(Boolean) as string[]){ try{ const {r,text}=await fetchText(c); if(!r.ok) continue; const ls=locs(text); const isIndex=/<sitemapindex/i.test(text); if(isIndex){ for(const k of ls.slice(0,3)){ try{ const r2=await fetchText(k); if(r2.r.ok) for(const l of locs(r2.text)) out.add(l);}catch{} } } else { for(const l of ls) out.add(l);} if(out.size) break; }catch{} } return [...out].filter(u=>same(origin,u)).slice(0,limit); }

competitorRoutes.get("/", async (c) => {
  const { DB } = c.env; const websiteId = c.req.query("website_id");
  const q = websiteId ? DB.prepare("SELECT * FROM competitors WHERE website_id=? ORDER BY created_at DESC").bind(websiteId) : DB.prepare("SELECT * FROM competitors ORDER BY created_at DESC LIMIT 200");
  const { results } = await q.all(); return c.json({ items: results || [] });
});
competitorRoutes.post("/", async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Upsert.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const id = crypto.randomUUID(); const now = new Date().toISOString();
  await c.env.DB.prepare("INSERT INTO competitors (id,website_id,name,domain,sitemap_url,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
    .bind(id,p.data.website_id,p.data.name,p.data.domain,p.data.sitemap_url||null,p.data.notes||null,now,now).run();
  return c.json(await c.env.DB.prepare("SELECT * FROM competitors WHERE id=?").bind(id).first(),201);
});
competitorRoutes.delete("/:id", uuidParam, async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  const id=c.req.param("id"); const ex = await c.env.DB.prepare("SELECT id FROM competitors WHERE id=?").bind(id).first();
  if(!ex) return c.json({error:"not_found"},404);
  await c.env.DB.prepare("DELETE FROM competitors WHERE id=?").bind(id).run(); return c.json({ok:true});
});

competitorRoutes.post("/:id/crawl", uuidParam, async (c) => {
  const user = c.get("user"); if (!user || (user.role !== "admin" && user.role !== "super_admin")) return c.json({ error:"forbidden" }, 403);
  let body:any; try{ body=await c.req.json(); } catch { body={}; }
  const p = CrawlBody.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const comp = await c.env.DB.prepare("SELECT * FROM competitors WHERE id=?").bind(c.req.param("id")).first<any>();
  if(!comp) return c.json({error:"not_found"},404);
  const origin = new URL(comp.domain).origin;
  const urls = await sitemapUrls(origin, comp.sitemap_url, p.data.max_pages);
  const targets = urls.length ? urls : [norm(comp.domain)];
  const pages:any[] = [];
  for (const url of targets.slice(0,p.data.max_pages)) {
    try {
      const {r,text} = await fetchText(url);
      const finalUrl = r.url || url;
      const ct=(r.headers.get("content-type")||"").toLowerCase();
      let title=null, description=null, h1=null, wordCount=0, internalLinks=0, externalLinks=0;
      if (ct.includes("text/html")) {
        const tm=text.match(/<title[^>]*>([\s\S]*?)<\/title>/i); title=tm?strip(tm[1]):null;
        const md=text.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i)||text.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i);
        description=md?md[1].trim():null;
        const h1m=text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i); h1=h1m?strip(h1m[1]):null;
        wordCount = strip(text).split(/\s+/).filter(Boolean).length;
        const links = text.match(/<a\b[^>]*href=["']([^"']+)["']/gi)||[];
        for(const a of links){ const m=a.match(/href=["']([^"']+)["']/i); const u=m?abs(finalUrl,m[1]):null; if(!u) continue; if(same(origin,u)) internalLinks++; else externalLinks++; }
      }
      const row = { url: finalUrl, status_code:r.status, title, meta_description:description, h1, word_count:wordCount, internal_links:internalLinks, external_links:externalLinks };
      pages.push(row);
      await c.env.DB.prepare("INSERT INTO competitor_pages (id,competitor_id,url,status_code,title,meta_description,h1,word_count,internal_links,external_links,fetched_at,raw_meta) VALUES (?,?,?,?,?,?,?,?,?,?,datetime('now'),?)")
        .bind(crypto.randomUUID(), comp.id, row.url, row.status_code, row.title, row.meta_description, row.h1, row.word_count, row.internal_links, row.external_links, JSON.stringify({source:'crawler'})).run();
    } catch (e:any) {
      pages.push({ url, error:String(e?.message||e) });
    }
  }
  await c.env.DB.prepare("UPDATE competitors SET updated_at=datetime('now') WHERE id=?").bind(comp.id).run();
  await c.env.DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))").bind(crypto.randomUUID(), c.get("user")?.id ?? null, 'competitor.crawl', 'competitor:'+comp.id, JSON.stringify({pages:pages.length, origin})).run();
  return c.json({ ok:true, competitor:{id:comp.id,name:comp.name,domain:comp.domain}, pagesCrawled: pages.length, pages });
});

competitorRoutes.get("/:id/pages", uuidParam, async (c) => {
  const { results } = await c.env.DB.prepare("SELECT * FROM competitor_pages WHERE competitor_id=? ORDER BY fetched_at DESC LIMIT 100").bind(c.req.param("id")).all();
  return c.json({ items: results || [] });
});

competitorRoutes.get("/gap/:websiteId", async (c) => {
  const websiteId = c.req.param("websiteId");
  const DB = c.env.DB;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(websiteId).first<any>();
  if (!site) return c.json({ error: "not_found", message: "Website not found" }, 404);
  const kws = await DB.prepare("SELECT term,impressions,clicks,ctr,position,opportunity_score,intent,status FROM keywords WHERE website_id=? ORDER BY COALESCE(opportunity_score,0) DESC, COALESCE(impressions,0) DESC LIMIT 200").bind(websiteId).all<any>();
  const comps = await DB.prepare("SELECT id,name,domain FROM competitors WHERE website_id=? ORDER BY created_at DESC LIMIT 20").bind(websiteId).all<any>();
  const compIds = (comps.results||[]).map((x:any)=>x.id);
  let pages:any[] = [];
  if (compIds.length) {
    const placeholders = compIds.map(()=>"?").join(",");
    const res = await DB.prepare(`SELECT competitor_id,url,title,meta_description,h1,word_count FROM competitor_pages WHERE competitor_id IN (${placeholders}) ORDER BY fetched_at DESC LIMIT 300`).bind(...compIds).all<any>();
    pages = res.results || [];
  }
  const norm = (v:any) => String(v||"").toLowerCase();
  const corpus = pages.map(p => norm(p.title) + " " + norm(p.meta_description) + " " + norm(p.h1) + " " + norm(p.url));
  const hasTerm = (term:string) => {
    const t = norm(term).trim();
    if (!t) return false;
    return corpus.some(text => text.includes(t));
  };
  const gaps:any[] = [];
  const covered:any[] = [];
  for (const k of (kws.results||[])) {
    const item = { term: k.term, impressions: k.impressions, clicks: k.clicks, ctr: k.ctr, position: k.position, opportunity_score: k.opportunity_score, intent: k.intent, status: k.status };
    if (hasTerm(k.term)) covered.push(item); else gaps.push(item);
  }
  return c.json({
    ok: true,
    website: { id: site.id, name: site.name, domain: site.domain },
    summary: {
      competitors: (comps.results||[]).length,
      competitorPagesScanned: pages.length,
      keywordsAnalyzed: (kws.results||[]).length,
      gapCount: gaps.length,
      coveredCount: covered.length,
      method: "Deterministic text match: checks if real GSC keyword term appears in crawled competitor title/meta/H1/URL. No fake volumes or AI guesses."
    },
    gaps: gaps.slice(0,100),
    covered: covered.slice(0,100),
  });
});

export default competitorRoutes;
