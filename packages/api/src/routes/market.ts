import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";

export const marketRoutes = new Hono<AppEnv>();
const Body = z.object({ website_id: z.string().min(1).max(100) });

function hostOf(u:string){ try { return new URL(u.startsWith("http")?u:"https://"+u).hostname.replace(/^www\./,''); } catch { return u.replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0]; } }

async function fetchJson(url:string, timeoutMs=10000){
  const c=new AbortController(); const t=setTimeout(()=>c.abort(), timeoutMs);
  try {
    const r=await fetch(url,{signal:c.signal, headers:{"user-agent":"BlueFluteXGrowthEngine/1.0 (+https://seo.blueflutex.in)","accept":"application/json,text/plain,*/*"}});
    const text=await r.text(); let data:any=null; try{data=text?JSON.parse(text):null;}catch{data=text;}
    return {ok:r.ok,status:r.status,data};
  } catch (e:any) {
    return {ok:false,status:0,data:null,error:String(e?.name==='AbortError'?'timeout':(e?.message||e))};
  } finally { clearTimeout(t); }
}

async function getTranco(domain:string){
  const r:any = await fetchJson(`https://tranco-list.eu/api/ranks/domain/${encodeURIComponent(domain)}`);
  if(!r.ok) return { provider:"Tranco", domain, ok:false, error:r.error || `HTTP ${r.status}`, ranks:[] as any[] };
  const ranks = Array.isArray(r.data?.ranks) ? r.data.ranks.slice(0,30) : [];
  const latest = ranks[0] || null;
  const prev = ranks[29] || ranks[ranks.length-1] || null;
  return { provider:"Tranco", domain, ok:true, latest_rank: latest?.rank ?? null, latest_date: latest?.date ?? null, rank_30d_ago: prev?.rank ?? null, rank_delta_30d: (latest?.rank!=null && prev?.rank!=null) ? (prev.rank - latest.rank) : null, ranks: ranks.slice(0,7), source_url:`https://tranco-list.eu/`, note:"Tranco is a research-oriented top-sites ranking (open data). Rank is a popularity/list proxy, not traffic." };
}

async function getLatestCcCollection(){
  const r:any = await fetchJson('https://index.commoncrawl.org/collinfo.json', 8000);
  if(!r.ok || !Array.isArray(r.data)) return null;
  return r.data[0] || null;
}

async function getCommonCrawlPresence(domain:string, collection:any){
  if(!collection?.['cdx-api']) return { provider:"Common Crawl", domain, ok:false, error:"No collection" };
  const api = collection['cdx-api'];
  const r:any = await fetchJson(`${api}?url=${encodeURIComponent(domain)}&matchType=domain&output=json&showNumPages=true&limit=1`, 8000);
  if(!r.ok) return { provider:"Common Crawl", domain, ok:false, error:r.error || `HTTP ${r.status}`, collection: collection.id, note:"Common Crawl CDX index presence unavailable/timed out (open data source)." };
  // showNumPages=true returns {"pages":N,"pageSize":N,"blocks":N} as first line/json
  let pages = null as number|null, pageSize=null as number|null;
  if (r.data && typeof r.data === 'object' && !Array.isArray(r.data)) { pages = Number(r.data.pages ?? r.data.pageCount ?? null); pageSize = Number(r.data.pageSize ?? null); }
  return { provider:"Common Crawl", domain, ok:true, collection: collection.id, collection_name: collection.name, index_pages: Number.isFinite(pages)?pages:null, page_size: Number.isFinite(pageSize)?pageSize:null, estimated_captured_urls: (Number.isFinite(pages)&&Number.isFinite(pageSize)) ? (pages!*pageSize!) : null, source_url:'https://commoncrawl.org/', note:"Common Crawl CDX index presence (open data). Count reflects captured URLs in this crawl index, not total traffic or backlinks." };
}

marketRoutes.post("/open-data", async (c) => {
  try {
  let body:any; try{ body=await c.req.json(); } catch { return c.json({error:"invalid_json"},400); }
  const p = Body.safeParse(body); if(!p.success) return c.json({error:"validation_error", issues:p.error.flatten().fieldErrors},400);
  const { DB } = c.env;
  const site = await DB.prepare("SELECT id,name,domain FROM websites WHERE id=?").bind(p.data.website_id).first() as any;
  if (!site) return c.json({ error:"not_found", message:"Website not found" }, 404);
  const comps = await DB.prepare("SELECT id,name,domain FROM competitors WHERE website_id=? ORDER BY created_at DESC LIMIT 10").bind(site.id).all() as any;
  const targets = [{ type:'site', id:site.id, name:site.name, domain:site.domain }, ...((comps.results||[]) as any[]).map((x:any)=>({type:'competitor', id:x.id, name:x.name, domain:x.domain}))];
  const seen = new Set<string>();
  const uniq = targets.filter(t=>{ const h=hostOf(t.domain); if(seen.has(h)) return false; seen.add(h); return true; }).slice(0,8); // cap for CF subrequest limits
  const collection = await getLatestCcCollection();
  const rows:any[] = [];
  const uniqWithHost = uniq.map((u:any)=>({ ...u, host: hostOf(u.domain) }));
  for (const t of uniqWithHost) {
    const host = t.host;
    const [tranco, cc] = await Promise.all([getTranco(host), getCommonCrawlPresence(host, collection)]);
    rows.push({ ...t, host, tranco, common_crawl: cc });
  }
  const fetched_at = new Date().toISOString();
  // store snapshot metadata (no fake metrics)
  try {
    await DB.prepare("INSERT INTO external_data_sources (id,website_id,kind,provider,status,config_json,last_import_at,notes,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,datetime('now'),datetime('now'))")
      .bind(crypto.randomUUID(), site.id, 'market_open_data', 'tranco+commoncrawl', 'connected', JSON.stringify({ collection: collection?.id||null, targets: uniqWithHost.map((u:any)=>u.host) }), fetched_at, 'Open-data market snapshot (Tranco rank + Common Crawl index presence). Not traffic estimates.').run();
  } catch {}
  return c.json({
    ok:true,
    site:{id:site.id,name:site.name,domain:site.domain},
    fetched_at,
    providers:[
      {name:'Tranco', type:'open_data', url:'https://tranco-list.eu/', license:'research/open access', data_date: rows[0]?.tranco?.latest_date || null},
      {name:'Common Crawl', type:'open_data', url:'https://commoncrawl.org/', license:'open data', data_date: collection?.to || collection?.from || null, collection: collection?.id || null}
    ],
    rows,
    notes:[
      'Real open-data signals only. No paid provider, no fake traffic numbers.',
      'Tranco rank is a popularity/ranking proxy (lower is better). It is NOT website traffic or revenue.',
      'Common Crawl index presence is captured-URL count in the selected crawl index. It is NOT backlinks, not traffic, and not complete coverage.',
      'Backlink gap (referring domains/anchors) requires Common Crawl web-graph processing or a backlink provider; this endpoint provides open-data market/presence proxies and stores provider+date.'
    ],
    limitations: { backlink_gap:'not_available_via_light_api', traffic_estimate:'not_available_as_open_exact_metric', capped_targets: uniq.length }
  });
  } catch (e:any) {
    return c.json({ error:'market_failed', message: String(e?.message || e) }, 500);
  }
});

export default marketRoutes;
