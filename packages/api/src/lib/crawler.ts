export type CrawlIssue = { issue_type: string; severity: "info"|"warning"|"error"|"critical"; url: string | null; title: string; description: string; recommendation: string; };
type Page = { url: string; finalUrl: string; status: number; ms: number; title: string|null; description: string|null; canonical: string|null; h1: string[]; h2Count: number; imagesMissingAlt: number; noindex: boolean; err?: string; };
const UA = "BlueFluteXGrowthEngineBot/1.0 (+https://seo.blueflutex.in)";
const norm = (u:string)=>u.endsWith("/")?u:u+"/";
const same = (a:string,b:string)=>{try{return new URL(a).origin===new URL(b).origin}catch{return false}};
const abs = (base:string,href:string)=>{try{const u=new URL(href,base); if(!/^https?:$/.test(u.protocol)) return null; u.hash=""; return u.toString()}catch{return null}};
const strip=(h:string)=>h.replace(/<script[\s\S]*?<\/script>/gi," ").replace(/<style[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim();
async function fetchText(url:string, timeoutMs:number){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(),timeoutMs); const started=Date.now();
  try{ const r=await fetch(url,{headers:{"user-agent":UA,accept:"text/html,application/xml,*/*"},redirect:"follow",signal:c.signal}); return {r,text:await r.text(),ms:Date.now()-started}; }
  finally{ clearTimeout(t); }
}
function parseRobots(txt:string){ const lines=txt.split(/\r?\n/).map(l=>l.trim()); let applies=false; const dis:string[]=[]; for(const l of lines){ if(!l||l.startsWith("#")) continue; const i=l.indexOf(":"); if(i<0) continue; const k=l.slice(0,i).trim().toLowerCase(); const v=l.slice(i+1).trim(); if(k==="user-agent") applies=v==="*"; else if(applies&&k==="disallow"&&v) dis.push(v); else if(k==="user-agent"&&v!=="*") applies=false; } return dis; }
const allowed=(path:string,dis:string[])=>!dis.some(r=>r==="/"||path.startsWith(r));
function locs(xml:string){ const out:string[]=[]; const re=/<loc>\s*([^<\s]+)\s*<\/loc>/gi; let m:RegExpExecArray|null; while((m=re.exec(xml))) out.push(m[1].trim()); return out; }
async function sitemapUrls(origin:string,sitemapUrl:string|null,timeoutMs:number,limit:number){
  const out=new Set<string>(); const cands=[sitemapUrl, origin + "/sitemap.xml"].filter(Boolean) as string[];
  for(const c of cands){ try{ const {r,text}=await fetchText(c,timeoutMs); if(!r.ok) continue; const ls=locs(text); const isIndex=/<sitemapindex/i.test(text); const kids=isIndex?ls.slice(0,3):[];
    if(isIndex){ for(const k of kids){ try{ const r2=await fetchText(k,timeoutMs); if(r2.r.ok) for(const l of locs(r2.text)) out.add(l);}catch{} } } else { for(const l of ls) out.add(l); }
    if(out.size) break; }catch{} }
  return [...out].filter(u=>same(origin,u)).slice(0,limit);
}
async function crawlPage(url:string,timeoutMs:number):Promise<Page>{
  try{
    const {r,text,ms}=await fetchText(url,timeoutMs); const finalUrl=r.url||url; const ct=(r.headers.get("content-type")||"").toLowerCase();
    if(!ct.includes("text/html")) return {url,finalUrl,status:r.status,ms,title:null,description:null,canonical:null,h1:[],h2Count:0,imagesMissingAlt:0,noindex:false};
    const tm = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = tm ? (strip(tm[1]) || null) : null;
    const md = text.match(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i) || text.match(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["'][^>]*>/i);
    const description = md ? md[1].trim() : null;
    const can = text.match(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["'][^>]*>/i) || text.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["']canonical["'][^>]*>/i);
    const canonical = can ? abs(finalUrl, can[1].trim()) : null;
    const h1:string[]=[]; const h1re=/<h1[^>]*>([\s\S]*?)<\/h1>/gi; let m:RegExpExecArray|null; while((m=h1re.exec(text))){ const t=strip(m[1]); if(t) h1.push(t); }
    const h2Count=(text.match(/<h2\b/gi)||[]).length;
    const imgs=text.match(/<img\b[^>]*>/gi)||[]; let imagesMissingAlt=0; for(const img of imgs){ const alt=img.match(/\balt=["']([^"']*)["']/i); if(!alt||!alt[1].trim()) imagesMissingAlt++; }
    const robotsMeta=(text.match(/<meta[^>]+name=["']robots["'][^>]*content=["']([^"']*)["'][^>]*>/i)?.[1]||"").toLowerCase();
    return {url,finalUrl,status:r.status,ms,title,description,canonical,h1,h2Count,imagesMissingAlt,noindex:robotsMeta.includes("noindex")};
  }catch(e:any){ return {url,finalUrl:url,status:0,ms:0,title:null,description:null,canonical:null,h1:[],h2Count:0,imagesMissingAlt:0,noindex:false,err:String(e?.message||e)}; }
}


export async function crawlPublicPage(url:string){
  const timeoutMs=8000;
  const page = await crawlPage(url, timeoutMs);
  let wordCount = 0;
  try {
    const {r,text} = await fetchText(url, timeoutMs);
    const ct = (r.headers.get('content-type')||'').toLowerCase();
    if (ct.includes('text/html') && text) {
      const body = strip(text).trim();
      wordCount = body ? body.split(/\s+/).length : 0;
    }
  } catch {}
  return {
    url: page.finalUrl || url,
    status: page.status,
    title: page.title,
    metaDescription: page.description,
    h1: page.h1?.[0] || null,
    wordCount,
    error: page.err || null,
  };
}

export async function runSeoAudit(website:{id:string;name:string;domain:string;sitemap_url:string|null}, maxPages=10){
  const origin=new URL(website.domain).origin; const timeoutMs=8000; const issues:CrawlIssue[]=[]; const notes:string[]=[];
  let dis:string[]=[];
  try{ const robots=await fetchText(origin + "/robots.txt", timeoutMs);
    if(robots.r.ok){ dis=parseRobots(robots.text); if(/disallow:\s*\/\s*$/im.test(robots.text)) issues.push({issue_type:"robots_blocks_all",severity:"critical",url:origin + "/robots.txt",title:"robots.txt blocks all crawling",description:"robots.txt contains Disallow: / for all user agents.",recommendation:"Update robots.txt to allow public pages."}); }
    else { issues.push({issue_type:"robots_missing",severity:"warning",url:origin + "/robots.txt",title:"robots.txt not found",description:"robots.txt returned HTTP " + robots.r.status + ".",recommendation:"Add a robots.txt with sitemap reference."}); }
  } catch(e:any){ issues.push({issue_type:"robots_fetch_error",severity:"warning",url:origin + "/robots.txt",title:"robots.txt fetch failed",description:String(e?.message||e),recommendation:"Ensure robots.txt is reachable."}); }

  const sm = await sitemapUrls(origin, website.sitemap_url, timeoutMs, maxPages);
  if(sm.length===0) issues.push({issue_type:"sitemap_missing_or_empty",severity:"error",url:website.sitemap_url|| (origin + "/sitemap.xml"),title:"Sitemap missing or empty",description:"No crawlable URLs discovered from sitemap.",recommendation:"Provide a valid XML sitemap with canonical public URLs."}); else notes.push("Sitemap URLs discovered: " + sm.length);
  const targets = sm.length?sm:[norm(website.domain)];
  const pages:Page[]=[];
  for(const u of targets.slice(0,maxPages)){ const pth=new URL(u).pathname; if(!allowed(pth,dis)){ issues.push({issue_type:"blocked_by_robots",severity:"warning",url:u,title:"URL blocked by robots.txt",description:"Path " + pth + " is disallowed by robots.txt.",recommendation:"Remove disallow rule or remove URL from sitemap."}); continue; } pages.push(await crawlPage(u,timeoutMs)); }

  const titles=new Map<string,string[]>(); const descs=new Map<string,string[]>();
  for(const p of pages){
    if(p.err) issues.push({issue_type:"fetch_error",severity:"error",url:p.url,title:"Page fetch failed",description:p.err,recommendation:"Ensure the URL is reachable and returns HTML."});
    if(p.status>=400) issues.push({issue_type:"http_error",severity:p.status>=500?"critical":"error",url:p.url,title:"HTTP " + p.status + " response",description:p.url + " returned HTTP " + p.status + ".",recommendation:"Fix the broken page or redirect to the correct URL."});
    if(p.status>0 && p.ms>2000) issues.push({issue_type:"slow_response",severity:"warning",url:p.url,title:"Slow response time",description:"Response time " + p.ms + "ms.",recommendation:"Optimize server/CDN/cache for faster TTFB."});
    if(!p.title) issues.push({issue_type:"missing_title",severity:"error",url:p.url,title:"Missing title tag",description:"No <title> found.",recommendation:"Add a unique descriptive title tag."});
    else { if(p.title.length<20||p.title.length>65) issues.push({issue_type:"title_length",severity:"warning",url:p.url,title:"Title length outside recommended range",description:"Title length is " + p.title.length + " chars.",recommendation:"Aim for ~30-60 characters with the primary keyword."}); const k=p.title.toLowerCase(); titles.set(k,[...(titles.get(k)||[]),p.url]); }
    if(!p.description) issues.push({issue_type:"missing_meta_description",severity:"warning",url:p.url,title:"Missing meta description",description:"No meta description found.",recommendation:"Add a concise meta description (80-160 chars)."});
    else { const k=p.description.toLowerCase(); descs.set(k,[...(descs.get(k)||[]),p.url]); }
    if(p.h1.length===0) issues.push({issue_type:"missing_h1",severity:"warning",url:p.url,title:"Missing H1",description:"No H1 heading found.",recommendation:"Add one clear H1 describing the page topic."});
    if(p.h1.length>1) issues.push({issue_type:"multiple_h1",severity:"info",url:p.url,title:"Multiple H1 tags",description:"Found " + p.h1.length + " H1 tags.",recommendation:"Use a single primary H1 where possible."});
    if(!p.canonical) issues.push({issue_type:"missing_canonical",severity:"warning",url:p.url,title:"Missing canonical tag",description:"No canonical link found.",recommendation:"Add a canonical URL pointing to the preferred URL."});
    else if(norm(p.canonical)!==norm(p.finalUrl)) issues.push({issue_type:"canonical_mismatch",severity:"warning",url:p.url,title:"Canonical differs from page URL",description:"Canonical " + p.canonical + " differs from " + p.finalUrl + ".",recommendation:"Confirm canonical points to the intended preferred URL."});
    if(p.noindex) issues.push({issue_type:"noindex",severity:"warning",url:p.url,title:"Page is noindex",description:"Meta robots includes noindex.",recommendation:"Remove noindex if this page should be indexed."});
    if(p.imagesMissingAlt>0) issues.push({issue_type:"images_missing_alt",severity:"warning",url:p.url,title:"Images missing alt text",description:p.imagesMissingAlt + " image(s) missing alt.",recommendation:"Add descriptive alt text to meaningful images."});
  }
  for(const [,urls] of titles){ if(urls.length>1) issues.push({issue_type:"duplicate_title",severity:"warning",url:urls[0],title:"Duplicate title tag",description:"Same title used on " + urls.length + " pages.",recommendation:"Give each page a unique title."}); }
  for(const [,urls] of descs){ if(urls.length>1) issues.push({issue_type:"duplicate_meta_description",severity:"info",url:urls[0],title:"Duplicate meta description",description:"Same meta description used on " + urls.length + " pages.",recommendation:"Write unique meta descriptions per page."}); }

  const summary = { website: website.name, origin, pagesCrawled: pages.length, sitemapUrlsDiscovered: sm.length, issueCount: issues.length, critical: issues.filter(x=>x.severity==="critical").length, errors: issues.filter(x=>x.severity==="error").length, warnings: issues.filter(x=>x.severity==="warning").length, info: issues.filter(x=>x.severity==="info").length, notes, scoring: "Score = 100 - (critical*15 + error*8 + warning*3 + info*1), clamped 0-100 (heuristic, not a Google ranking score)." };
  const score = Math.max(0, 100 - summary.critical*15 - summary.errors*8 - summary.warnings*3 - summary.info*1);
  return { summary: { ...summary, score }, issues, pages: pages.map(p=>({url:p.finalUrl,status:p.status,responseMs:p.ms,title:p.title})) };
}
