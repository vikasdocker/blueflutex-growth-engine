import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";

export const backlinksRoutes = new Hono<AppEnv>();
const Body = z.object({ website_id: z.string().min(1).max(100), max_competitors: z.coerce.number().int().min(1).max(5).default(3), max_pages_per_competitor: z.coerce.number().int().min(1).max(5).default(3) });

function hostOf(u:string){ try { return new URL(u.startsWith("http")?u:"https://"+u).hostname.replace(/^www\./,''); } catch { return u.replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0]; } }
async function fetchText(url:string, timeoutMs=8000){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(), timeoutMs);
  try { const r=await fetch(url,{signal:c.signal, redirect:'follow', headers:{"user-agent":"BlueFluteXGrowthEngine/1.0 (+https://seo.blueflutex.in)","accept":"text/html,*/*"}}); return {ok:r.ok,status:r.status,url:r.url, text: await r.text()}; }
  finally { clearTimeout(t); }
}

backlinksRoutes.post("/gap-sample", async (c) => {
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Body.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const myHost = hostOf(site.domain);
  const comps = await DB.prepare("SELECT id,name,domain FROM competitors WHERE website_id=? ORDER BY created_at DESC LIMIT 10").bind(site.id).all() as any;
  const targets = ((comps.results||[]) as any[]).slice(0, p.data.max_competitors);
  if (!targets.length) return c.json({ error:"no_competitors", message:"Add competitors first." }, 400);

  const rows:any[] = [];
  for (const comp of targets) {
    const pages = await DB.prepare("SELECT url,title FROM competitor_pages WHERE competitor_id=? ORDER BY fetched_at DESC LIMIT ?").bind(comp.id, p.data.max_pages_per_competitor).all() as any;
    const pageRows = ((pages.results||[]) as any[]).slice(0, p.data.max_pages_per_competitor);
    // fallback to homepage
    if (!pageRows.length) pageRows.push({ url: comp.domain, title: null });
    const checks:any[] = [];
    for (const pg of pageRows) {
      try {
        const res = await fetchText(pg.url);
        const hay = (res.text || "").toLowerCase();
        const linksToUs = hay.includes(myHost.toLowerCase());
        // extract hrefs containing host (simple evidence)
        const hrefs: string[] = [];
        const re = /href=["']([^"']+)["']/ig; let m:RegExpExecArray|null; let n=0;
        while ((m=re.exec(res.text||"")) && n<500) { n++; const href=m[1]; if (href.toLowerCase().includes(myHost.toLowerCase())) hrefs.push(href.slice(0,300)); }
        checks.push({ page_url: res.url || pg.url, status: res.status, links_to_target_domain: linksToUs, evidence_hrefs: Array.from(new Set(hrefs)).slice(0,5), title: pg.title || null });
      } catch (e:any) {
        checks.push({ page_url: pg.url, error: String(e?.message||e), links_to_target_domain: false, evidence_hrefs: [] });
      }
    }
    const found = checks.filter(x=>x.links_to_target_domain);
    rows.push({ competitor: { id: comp.id, name: comp.name, domain: comp.domain, host: hostOf(comp.domain) }, pages_checked: checks.length, pages_linking_to_target: found.length, gap_candidate: checks.length>0 && found.length===0, checks });
  }

  const summary = { competitors_checked: rows.length, competitors_with_no_observed_link_to_target: rows.filter(r=>r.gap_candidate).length, total_pages_checked: rows.reduce((s,r)=>s+r.pages_checked,0), total_pages_with_observed_link: rows.reduce((s,r)=>s+r.pages_linking_to_target,0) };
  const fetched_at = new Date().toISOString();
  try {
    await DB.prepare("INSERT INTO external_data_sources (id,website_id,kind,provider,status,config_json,last_import_at,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))")
      .bind(crypto.randomUUID(), site.id, 'backlink_gap_sample', 'direct_crawl_open', 'connected', JSON.stringify({ method:'sampled_competitor_page_fetch', target: myHost, competitors: rows.map(r=>r.competitor.host) }), fetched_at, 'Sampled backlink-gap check by fetching crawled competitor pages and looking for target-domain links. Evidence-based but incomplete.').run();
  } catch {}
  return c.json({
    ok:true,
    site:{id:site.id,name:site.name,domain:site.domain, host: myHost},
    fetched_at,
    method: { name:'Sampled competitor page crawl check (open/direct)', type:'open_source_method', description:'Fetches known competitor pages (from your competitor crawl) and checks HTML for links to your domain. Real evidence, not a backlink index.' },
    summary,
    rows,
    notes:[
      'Real sampled evidence only. A "gap candidate" means no link to your domain was observed in sampled pages — NOT proof no backlink exists anywhere.',
      'For full backlink indexes/referring-domain coverage, connect a licensed/open backlink provider or process Common Crawl web graph offline (open data, large).',
      'Provider/source is direct page fetch; date is fetched_at.'
    ]
  });
});

export default backlinksRoutes;
