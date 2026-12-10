import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { AnimatedDonut } from "../components/AnimatedDonut";
import { Card, CardBody, CardHeader, Button, Alert, Spinner, DataTable, Badge } from "../components/ui";
import { apiJson, get, post } from "../lib/api";

const positionLabels = [
  { id: "top3", name: "1 to 3" },
  { id: "top10", name: "Above 3 to 10" },
  { id: "top20", name: "Above 10 to 20" },
  { id: "beyond20", name: "Above 20" },
  { id: "unreported", name: "Unreported" },
];

export default function Insights() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sites, setSites] = useState<any[]>([]);
  const [websiteId, setWebsiteId] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [gsc, setGsc] = useState<any>(null);
  const [ga4, setGa4] = useState<any>(null);
  const [ranks, setRanks] = useState<any[]>([]);
  const [rankRows, setRankRows] = useState<any[]>([]);
  const [newTerm, setNewTerm] = useState("");
  const [report, setReport] = useState<any>(null);
  const [aiRows, setAiRows] = useState<any[]>([]);
  const [market, setMarket] = useState<any>(null);
  const [gap, setGap] = useState<any>(null);
  const [webgap, setWebgap] = useState<any>(null);
  const [positions, setPositions] = useState<{ websiteId: string; counts?: Record<string, number> }>();

  useEffect(() => { if (!user) { navigate("/login"); return; } (async()=>{ try { const w = await get<{items:any[]}>("/api/websites?pageSize=50"); const ws=w.items||[]; setSites(ws); if(ws[0]) setWebsiteId(ws[0].id); } catch(e:any){ setError(e.message); } finally { setLoading(false); } })(); }, [user, navigate]);
  async function loadSiteData(id:string) { if(!id) return; try { const [t,s,a,g] = await Promise.all([get<any>('/api/rank/targets/'+id).catch(()=>({items:[]})), get<any>('/api/rank/snapshots/'+id).catch(()=>({items:[]})), get<any>('/api/ai-visibility/'+id).catch(()=>({items:[]})), get<any>('/api/backlinks/gap/'+encodeURIComponent(id)).catch(()=>null)]); setRanks(t.items||[]); setRankRows(s.items||[]); setAiRows(a.items||[]); setWebgap(g); } catch {} }
  useEffect(()=>{ if(websiteId) loadSiteData(websiteId); }, [websiteId]);
  useEffect(() => {
    if (!websiteId) return;
    const request = new AbortController();
    setPositions(undefined);
    apiJson<{ countsByPosition: Record<string, number> }>("/api/insights/search-positions/" + encodeURIComponent(websiteId), { signal: request.signal })
      .then(({ countsByPosition }) => {
        if (!request.signal.aborted) setPositions({ websiteId, counts: countsByPosition });
      })
      .catch(() => {
        if (!request.signal.aborted) setPositions({ websiteId });
      });
    return () => request.abort();
  }, [websiteId]);

  const run = async (name:string, fn:()=>Promise<void>) => { setBusy(name); setError(null); setMsg(null); try { await fn(); } catch(e:any){ setError(e.message); } finally { setBusy(""); } };
  const fmt = (v:any,n=2) => v==null?"":Number(v).toFixed(n);

  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  const currentPositions = positions?.websiteId === websiteId ? positions : undefined;
  const positionMessage = !websiteId ? "Select a website to see its imported Search Console queries."
    : !currentPositions ? "Loading search positions…"
    : !currentPositions.counts ? "Search positions could not be loaded."
    : undefined;
  return (<>
    <div style={{ display:"flex", justifyContent:"space-between", gap:12, flexWrap:"wrap", marginBottom:20 }}>
      <div><h1>Growth Insights</h1><p style={{color:"var(--color-text-secondary)", marginTop:4}}>Real GSC/GA4 insights, GSC-based rank tracking, content reports, and AI visibility checks. No fake data.</p></div>
      <select value={websiteId} onChange={e=>setWebsiteId(e.target.value)} style={{padding:"8px 10px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
        <option value="">Select website</option>{sites.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
    </div>
    {error && <Alert variant="error">{error}</Alert>}{msg && <Alert variant="success">{msg}</Alert>}

    <AnimatedDonut
      key={websiteId}
      title="Search queries by position"
      description="Average Google Search Console positions from the selected website’s saved queries"
      totalLabel="Imported queries"
      segments={positionLabels.map(label => ({ ...label, value: currentPositions?.counts?.[label.id] ?? 0 }))}
      message={positionMessage}
    />

    <Card><CardBody><CardHeader title="Keyword & page opportunities (Google Search Console, real)" />
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
        <Button onClick={()=>run("gsc", async()=>{ const r:any=await post('/api/insights/gsc-pages',{website_id:websiteId,days:28,limit:100}); setGsc(r); setMsg('GSC query+page insights loaded (real data).'); })} disabled={!websiteId||busy==="gsc"}>{busy==="gsc"?"Loading...":"Load GSC query+page insights"}</Button>
        <Button variant="secondary" onClick={()=>run("ga4", async()=>{ const r:any=await post('/api/insights/ga4-landing-pages',{website_id:websiteId,days:28,limit:50}); setGa4(r); setMsg('GA4 landing pages loaded (real data).'); })} disabled={!websiteId||busy==="ga4"}>{busy==="ga4"?"Loading...":"Load GA4 landing pages"}</Button>
      </div>
      {gsc && <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:12}}>Window {gsc.start}..{gsc.end} (prev {gsc.prevStart}..{gsc.prevEnd}). Rows: {gsc.totals?.rows||0}. {gsc.note}</div>}
      {gsc && <><h3 style={{margin:"8px 0"}}>Opportunities (high impressions, low CTR)</h3>
        <div className="table-wrapper"><DataTable columns={[{key:"query",label:"Query"},{key:"page",label:"Page"},{key:"impressions",label:"Impr."},{key:"clicks",label:"Clicks"},{key:"ctr",label:"CTR"},{key:"position",label:"Pos."},{key:"clicksDelta",label:"Clicks Δ"}]} data={gsc.opportunities||[]} renderCell={(v:any,c:string)=> c==="ctr"? fmt(v,3): c==="position"? fmt(v,1): c==="page"? <span style={{fontSize:11,wordBreak:"break-all"}}>{String(v||"")}</span> : String(v??"")} /></div>
        <h3 style={{margin:"16px 0 8px"}}>Declining queries (vs previous window)</h3>
        <div className="table-wrapper"><DataTable columns={[{key:"query",label:"Query"},{key:"page",label:"Page"},{key:"prevClicks",label:"Prev clicks"},{key:"clicks",label:"Clicks"},{key:"clicksDelta",label:"Delta"},{key:"position",label:"Pos."}]} data={gsc.declining||[]} renderCell={(v:any,c:string)=> c==="page"? <span style={{fontSize:11,wordBreak:"break-all"}}>{String(v||"")}</span> : c==="position"?fmt(v,1): String(v??"")} /></div>
        <h3 style={{margin:"16px 0 8px"}}>Cannibalization (multiple URLs ranking for same query)</h3>
        <div className="table-wrapper"><DataTable columns={[{key:"query",label:"Query"},{key:"pages",label:"Pages"},{key:"totalImpressions",label:"Impr."},{key:"totalClicks",label:"Clicks"},{key:"topPages",label:"Top pages"}]} data={gsc.cannibalization||[]} renderCell={(v:any,c:string)=> c==="topPages"? <span style={{fontSize:11}}>{(v||[]).map((p:any)=>p.page).join(" | ")}</span> : String(v??"")} /></div></>}
      {ga4 && <><h3 style={{margin:"16px 0 8px"}}>GA4 landing pages (real)</h3><div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>{ga4.startDate}..{ga4.endDate}. {ga4.note}</div>
        <div className="table-wrapper"><DataTable columns={[{key:"landingPage",label:"Landing page"},{key:"sessions",label:"Sessions"},{key:"totalUsers",label:"Users"},{key:"engagementRate",label:"Engagement"},{key:"keyEvents",label:"Key events"}]} data={ga4.rows||[]} renderCell={(v:any,c:string)=> c==="engagementRate"?fmt(v,3): c==="landingPage"? <span style={{fontSize:11,wordBreak:"break-all"}}>{String(v||"")}</span> : String(v??"")} /></div></>}
    </CardBody></Card>

    <div style={{height:16}} />
    <Card><CardBody><CardHeader title="Position tracking (GSC average position — real)" />
      <p style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:10}}>Tracks Google Search Console average position for selected queries. Not live SERP scraping. Country/device stored for future SERP provider support.</p>
      <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12}}>
        <input value={newTerm} onChange={e=>setNewTerm(e.target.value)} placeholder="Keyword/query to track" style={{padding:"8px 10px",border:"1px solid var(--color-border)",borderRadius:8,minWidth:240}} />
        <Button variant="secondary" onClick={()=>run("target", async()=>{ await post('/api/rank/targets',{website_id:websiteId,term:newTerm.trim(),country:'ALL',device:'ALL'}); setNewTerm(''); await loadSiteData(websiteId); setMsg('Rank target added.'); })} disabled={!websiteId||!newTerm.trim()||busy==="target"}>Add target</Button>
        <Button onClick={()=>run("rank", async()=>{ const r:any=await post('/api/rank/run',{website_id:websiteId,days:28}); setMsg('GSC position check complete: '+(r.upserted||0)+' snapshot(s).'); await loadSiteData(websiteId); })} disabled={!websiteId||busy==="rank"||ranks.length===0}>{busy==="rank"?"Running...":"Run GSC position check"}</Button>
      </div>
      <div className="table-wrapper"><DataTable columns={[{key:"term",label:"Target"},{key:"country",label:"Country"},{key:"device",label:"Device"},{key:"active",label:"Active"}]} data={ranks} renderCell={(v:any,c:string)=> c==="active"? <Badge variant={v?"success":"neutral"}>{v?"Yes":"No"}</Badge> : String(v??"")} /></div>
      <h3 style={{margin:"16px 0 8px"}}>Recent rank snapshots</h3>
      <div className="table-wrapper"><DataTable columns={[{key:"date",label:"Date"},{key:"term",label:"Query"},{key:"position",label:"GSC pos."},{key:"clicks",label:"Clicks"},{key:"impressions",label:"Impr."},{key:"page_url",label:"Top page"}]} data={rankRows} renderCell={(v:any,c:string)=> c==="position"? (v==null?"n/a":Number(v).toFixed(2)) : c==="page_url"? <span style={{fontSize:11,wordBreak:"break-all"}}>{String(v||"")}</span> : String(v??"")} /></div>
    </CardBody></Card>

    <div style={{height:16}} />
    <Card><CardBody><CardHeader title="Content performance report (real before/after windows)" />
      <div style={{display:"flex",gap:8,marginBottom:12}}><Button variant="secondary" onClick={()=>run("report", async()=>{ const r:any=await get('/api/reports/content-performance/'+encodeURIComponent(websiteId)); setReport(r); setMsg('Content performance report loaded.'); })} disabled={!websiteId||busy==="report"}>{busy==="report"?"Loading...":"Load report"}</Button></div>
      {report && <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>{report.note}</div>}
      {report && <div className="table-wrapper"><DataTable columns={[{key:"title",label:"Content"},{key:"status",label:"Status"},{key:"published_at",label:"Published"},{key:"gsc_before",label:"GSC before (28d)"},{key:"gsc_after",label:"GSC after (28d)"}]} data={report.items||[]} renderCell={(v:any,c:string)=> { if(c==="status") return <Badge variant={v==="published"?"success":"neutral"}>{String(v)}</Badge>; if(c==="gsc_before"||c==="gsc_after") return v? <span style={{fontSize:11}}>Clicks {v.clicks} / Impr {v.impressions} / CTR {v.ctr ?? "n/a"}</span> : <span style={{fontSize:11,color:"var(--color-text-tertiary)"}}>n/a</span>; return <span style={{fontSize:12}}>{String(v??"")}</span>; }} /></div>}
    </CardBody></Card>

    <div style={{height:16}} />
    <Card><CardBody><CardHeader title="AI visibility checks (Zynx prompt test — transparent)" />
      <p style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:10}}>Runs fixed prompts against the configured Zynx model and records whether the response mentioned/cited your domain. Not ChatGPT/Perplexity/Gemini coverage and not market share.</p>
      <div style={{display:"flex",gap:8,marginBottom:12}}><Button variant="secondary" onClick={()=>run("ai", async()=>{ const r:any=await post('/api/ai-visibility/run',{website_id:websiteId}); setMsg('AI visibility prompt check complete ('+(r.rows||[]).length+' prompts).'); await loadSiteData(websiteId); })} disabled={!websiteId||busy==="ai"}>{busy==="ai"?"Running...":"Run AI visibility check"}</Button></div>
      <div className="table-wrapper"><DataTable columns={[{key:"created_at",label:"When"},{key:"model",label:"Model"},{key:"prompt",label:"Prompt"},{key:"cited",label:"Cited domain"},{key:"excerpt",label:"Excerpt"}]} data={aiRows} renderCell={(v:any,c:string)=> c==="cited"? <Badge variant={v?"success":"warning"}>{v?"Yes":"No"}</Badge> : <span style={{fontSize:11}}>{String(v??"")}</span>} /></div>
    </CardBody></Card>

    <div style={{height:16}} />
    <Card><CardBody><CardHeader title="Traffic & market signals (open data, real)" />
      <p style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:10}}>Uses open data providers (Tranco rank + Common Crawl index presence). Real proxy signals with provider+date — not paid traffic estimates.</p>
      <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap"}}>
        <Button variant="secondary" onClick={()=>run("market", async()=>{ const r:any=await post('/api/market/open-data',{website_id:websiteId}); setMarket(r); setMsg('Open market data loaded (Tranco/Common Crawl).'); })} disabled={!websiteId||busy==="market"}>{busy==="market"?"Loading...":"Load open market data"}</Button>
      </div>
      {market && <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>Fetched {market.fetched_at}. Providers: {(market.providers||[]).map((p:any)=>p.name + (p.data_date? ' ('+p.data_date+')':'') + (p.collection? ' ['+p.collection+']':'')).join(', ')}. {(market.notes||[])[0]}</div>}
      {market && <div className="table-wrapper"><DataTable columns={[{key:"name",label:"Site"},{key:"host",label:"Host"},{key:"tranco",label:"Tranco rank (latest)"},{key:"common_crawl",label:"Common Crawl URLs (index est.)"},{key:"note",label:"Signal type"}]} data={(market.rows||[]).map((r:any)=>({ name:r.name, host:r.host, tranco: r.tranco?.ok ? ('#'+r.tranco.latest_rank + (r.tranco.rank_delta_30d!=null ? (' (30d delta '+(r.tranco.rank_delta_30d>0?'+':'')+r.tranco.rank_delta_30d+')') : '')) : (r.tranco?.error||'n/a'), common_crawl: r.common_crawl?.ok ? (r.common_crawl.estimated_captured_urls!=null ? Number(r.common_crawl.estimated_captured_urls).toLocaleString() : 'n/a') : (r.common_crawl?.error||'n/a'), note: r.type==='site'?'Your site (proxy)':'Competitor (proxy)' }))} renderCell={(v:any)=> <span style={{fontSize:12}}>{String(v??'')}</span>} /></div>}
      {market && <div style={{marginTop:8,fontSize:11,color:"var(--color-text-secondary)"}}>{(market.notes||[]).slice(1).join(' ')}</div>}
    </CardBody></Card>

    <div style={{height:16}} />
    <Card><CardBody><CardHeader title="Backlink gap (sampled open crawl check, real evidence)" />
      <p style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:10}}>Samples crawled competitor pages and checks whether they link to your domain. Real evidence with URLs; not a full backlink index.</p>
      <div style={{display:"flex",gap:8,marginBottom:12,flexWrap:"wrap"}}>
        <Button variant="secondary" onClick={()=>run("gap", async()=>{ const r:any=await post('/api/backlinks/gap-sample',{website_id:websiteId, max_competitors:3, max_pages_per_competitor:3}); setGap(r); setMsg('Backlink gap sample completed.'); })} disabled={!websiteId||busy==="gap"}>{busy==="gap"?"Checking...":"Run backlink gap sample"}</Button>
      </div>
      {gap && <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>Fetched {gap.fetched_at}. Method: {gap.method?.name}. {(gap.notes||[])[0]}</div>}
      {gap && <div className="table-wrapper"><DataTable columns={[{key:"competitor",label:"Competitor"},{key:"pages_checked",label:"Pages checked"},{key:"pages_linking_to_target",label:"Pages linking to you"},{key:"gap_candidate",label:"Gap candidate"}]} data={(gap.rows||[]).map((r:any)=>({ competitor:(r.competitor?.name||'')+' ('+(r.competitor?.host||'')+')', pages_checked:r.pages_checked, pages_linking_to_target:r.pages_linking_to_target, gap_candidate:r.gap_candidate?'Yes (no link observed in sample)':'No / link observed' }))} renderCell={(v:any,c:string)=> c==='gap_candidate'? <Badge variant={String(v).startsWith('Yes')?'warning':'success'}>{String(v)}</Badge> : <span style={{fontSize:12}}>{String(v??'')}</span>} /></div>}
      {gap && <div style={{marginTop:10}}>{(gap.rows||[]).map((r:any)=> <div key={r.competitor?.id||r.competitor?.host} style={{fontSize:11, marginBottom:8}}><strong>{r.competitor?.name}</strong>: {(r.checks||[]).map((x:any)=>(x.page_url||'')+' ['+(x.status||'err')+'] '+(x.links_to_target_domain?'links-to-you':'no-link-observed')).join(' | ')}</div>)}</div>}
      {gap && <div style={{marginTop:8,fontSize:11,color:"var(--color-text-secondary)"}}>{(gap.notes||[]).slice(1).join(' ')}</div>}
      <div style={{marginTop:16,borderTop:"1px solid var(--color-border)",paddingTop:12}}>
        <div style={{fontWeight:600,marginBottom:6}}>Common Crawl web-graph gap (offline import, open data)</div>
        {webgap && webgap.items?.length ? (<>
          <div style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>Source: {webgap.source?.provider || 'Common Crawl web graph'} {webgap.source?.config?.source_date ? '('+webgap.source?.config.source_date+')' : ''}. Imported rows: {webgap.source?.config?.rows ?? webgap.items?.[0]?.total_referring_domains ?? ''}. {webgap.note}</div>
          <div className="table-wrapper"><DataTable columns={[{key:"competitor_domain",label:"Competitor domain"},{key:"total_referring_domains",label:"Referring domains (graph)"},{key:"gap_candidates",label:"Gap candidates"}]} data={webgap.items||[]} renderCell={(v:any)=> <span style={{fontSize:12}}>{String(v??"")}</span>} /></div>
          <div style={{marginTop:8,fontSize:11,color:"var(--color-text-secondary)"}}>Top referring domains linking to competitor (gap candidates = no observed link to target in this snapshot):</div>
          <div className="table-wrapper"><DataTable columns={[{key:"from_domain",label:"Linking domain"},{key:"num_hosts",label:"Host count"},{key:"links_to_target",label:"Links to target (graph)"}]} data={(webgap.items?.[0]?.top||[]).slice(0,20)} renderCell={(v:any)=> <span style={{fontSize:12}}>{String(v??"")}</span>} /></div>
        </>) : <div style={{fontSize:12,color:"var(--color-text-secondary)"}}>No web-graph import yet. Offline pipeline (Oracle VM + Common Crawl domain graph) can import real referring-domain gap rows with provider/date.</div>}
      </div>
    </CardBody></Card>
  </>);
}
