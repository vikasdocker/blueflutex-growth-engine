import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge, Input } from "../components/ui";
import { get, post, del } from "../lib/api";

export default function Competitors() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [sites, setSites] = useState<any[]>([]);
  const [websiteId, setWebsiteId] = useState("");
  const [items, setItems] = useState<any[]>([]);
  const [pages, setPages] = useState<any[]>([]);
  const [selected, setSelected] = useState<any>(null);
  const [gap, setGap] = useState<any>(null);
  const [form, setForm] = useState({ name: "", domain: "", sitemap_url: "", notes: "" });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!user) { navigate("/login"); return; } loadSites(); }, [user, navigate]);
  useEffect(() => { if (websiteId) loadCompetitors(websiteId); }, [websiteId]);

  async function loadSites() {
    try { const w = await get<{items:any[]}>("/api/websites?pageSize=50"); const ws=w.items??[]; setSites(ws); if(ws[0]) setWebsiteId(ws[0].id); }
    catch(e:any){ setError(e.message); } finally { setLoading(false); }
  }
  async function loadCompetitors(wid:string) {
    try { const r = await get<{items:any[]}>(`/api/competitors?website_id=${encodeURIComponent(wid)}`); setItems(r.items??[]); setPages([]); setSelected(null); setGap(null); }
    catch(e:any){ setError(e.message); }
  }
  async function loadGap() {
    if(!websiteId) return; setBusy(true); setError(null);
    try { const r:any = await get('/api/competitors/gap/' + encodeURIComponent(websiteId)); setGap(r); }
    catch(e:any){ setError(e.message); } finally { setBusy(false); }
  }
  async function add(e: React.FormEvent) {
    e.preventDefault(); if(!websiteId) return; setBusy(true); setError(null); setMsg(null);
    try { await post('/api/competitors', { website_id: websiteId, ...form }); setForm({name:"",domain:"",sitemap_url:"",notes:""}); setMsg("Competitor added."); await loadCompetitors(websiteId); }
    catch(e:any){ setError(e.message); } finally { setBusy(false); }
  }
  async function crawl(row:any) {
    setBusy(true); setError(null); setMsg(null);
    try { const r:any = await post(`/api/competitors/${row.id}/crawl`, { max_pages: 5 }); setMsg(`Crawled ${r.pagesCrawled} pages for ${row.name} (real crawl).`); setSelected(row); setPages(r.pages ?? []); }
    catch(e:any){ setError(e.message); } finally { setBusy(false); }
  }
  async function viewPages(row:any) {
    setBusy(true); setError(null);
    try { const r=await get<{items:any[]}>(`/api/competitors/${row.id}/pages`); setSelected(row); setPages(r.items??[]); }
    catch(e:any){ setError(e.message); } finally { setBusy(false); }
  }
  async function remove(row:any) {
    if(!confirm(`Delete competitor ${row.name}?`)) return; setBusy(true); setError(null);
    try { await del(`/api/competitors/${row.id}`); setMsg("Competitor removed."); await loadCompetitors(websiteId); }
    catch(e:any){ setError(e.message); } finally { setBusy(false); }
  }

  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
    <div style={{ display:"flex", justifyContent:"space-between", gap:"var(--space-3)", flexWrap:"wrap", marginBottom:"var(--space-5)" }}>
      <div><h1>Competitors</h1><p style={{color:"var(--color-text-secondary)", marginTop:"var(--space-1)"}}>Track competitor domains and crawl real public pages (titles/meta/headings/links). No fake data.</p></div>
      <div style={{display:"flex",gap:"var(--space-2)",alignItems:"center"}}>
        <select value={websiteId} onChange={e=>setWebsiteId(e.target.value)} style={{padding:"8px 10px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
          <option value="">Select website</option>
          {sites.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <Button variant="secondary" onClick={loadGap} disabled={busy||!websiteId}>Run keyword gap</Button>
      </div>
    </div>
    {error && <Alert variant="error">{error}</Alert>}
    {msg && <Alert variant="success">{msg}</Alert>}
    <Card><CardBody><CardHeader title="Add competitor" />
      <form onSubmit={add} style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:"var(--space-3)",alignItems:"end"}}>
        <Input label="Name" value={form.name} onChange={e=>setForm({...form,name:e.target.value})} required />
        <Input label="Domain" value={form.domain} onChange={e=>setForm({...form,domain:e.target.value})} placeholder="https://example.com" required />
        <Input label="Sitemap URL (optional)" value={form.sitemap_url} onChange={e=>setForm({...form,sitemap_url:e.target.value})} />
        <Input label="Notes (optional)" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} />
        <div><Button type="submit" disabled={busy||!websiteId}>{busy?"Working...":"Add competitor"}</Button></div>
      </form>
    </CardBody></Card>
    <div style={{height:"var(--space-4)"}} />
    <Card><CardBody><CardHeader title="Competitor list" />
      <div className="table-wrapper">
        {items.length===0 ? <EmptyState title="No competitors" description="Add a competitor domain for the selected website." /> : (
          <DataTable columns={[{key:"name",label:"Name"},{key:"domain",label:"Domain"},{key:"sitemap_url",label:"Sitemap"},{key:"actions",label:"Actions"}]} data={items}
            renderCell={(v:any,col:string,row:any)=>{
              if(col==="actions") return <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><Button variant="ghost" size="sm" onClick={()=>crawl(row)}>Crawl</Button><Button variant="ghost" size="sm" onClick={()=>viewPages(row)}>View pages</Button><Button variant="danger" size="sm" onClick={()=>remove(row)}>Remove</Button></div>;
              return <span style={{fontSize:12,wordBreak:"break-word"}}>{String(v ?? "")}</span>;
            }} />
        )}
      </div>
    </CardBody></Card>
    <div style={{height:"var(--space-4)"}} />
    {gap && <Card><CardBody><CardHeader title="Keyword gap (real GSC keywords vs crawled competitor pages)" />
      <p style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>{gap.summary?.method}</p>
      <p style={{fontSize:13,marginBottom:12}}>Competitors: {gap.summary?.competitors} | Pages scanned: {gap.summary?.competitorPagesScanned} | Keywords analyzed: {gap.summary?.keywordsAnalyzed} | Gaps: {gap.summary?.gapCount} | Covered: {gap.summary?.coveredCount}</p>
      <div className="table-wrapper">
        {(gap.gaps||[]).length===0 ? <EmptyState title="No gaps found" description="Import GSC keywords and crawl competitors first, or all keywords were matched." /> : (
          <DataTable columns={[{key:"term",label:"Keyword gap"},{key:"impressions",label:"Impr."},{key:"position",label:"Pos."},{key:"opportunity_score",label:"Opportunity"},{key:"intent",label:"Intent"}]} data={gap.gaps}
            renderCell={(v:any,col:string)=> col==="opportunity_score" ? <Badge variant={Number(v)>=50?"warning":"neutral"}>{String(v ?? "")}</Badge> : <span style={{fontSize:12}}>{String(v ?? "")}</span>} />
        )}
      </div>
    </CardBody></Card>}
    <div style={{height:"var(--space-4)"}} />
    <Card><CardBody><CardHeader title={selected ? `Crawled pages: ${selected.name}` : "Crawled pages"} />
      <div className="table-wrapper">
        {pages.length===0 ? <EmptyState title="No pages loaded" description="Crawl a competitor or view stored pages." /> : (
          <DataTable columns={[{key:"url",label:"URL"},{key:"status_code",label:"Status"},{key:"title",label:"Title"},{key:"meta_description",label:"Meta description"},{key:"h1",label:"H1"},{key:"word_count",label:"Words"}]} data={pages}
            renderCell={(v:any,col:string)=> col==="status_code" ? <Badge variant={Number(v)>=400?"error":"success"}>{String(v ?? "")}</Badge> : <span style={{fontSize:12,wordBreak:"break-word"}}>{String(v ?? "")}</span>} />
        )}
      </div>
    </CardBody></Card>
  </>);
}
