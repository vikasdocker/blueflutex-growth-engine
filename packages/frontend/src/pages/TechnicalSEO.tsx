import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { AnimatedDonut } from "../components/AnimatedDonut";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge, MetricCard } from "../components/ui";
import { get, post } from "../lib/api";
const severityLabels = [
  { id: "critical", name: "Critical" },
  { id: "error", name: "Errors" },
  { id: "warning", name: "Warnings" },
  { id: "info", name: "Info" },
];

export default function TechnicalSEO() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [audits, setAudits] = useState<any[]>([]);
  const [issues, setIssues] = useState<any[]>([]);
  const [activeBySeverity, setActiveBySeverity] = useState<Record<string, number>>();
  const [sites, setSites] = useState<any[]>([]);
  const [websiteId, setWebsiteId] = useState("");
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState<any>(null);
  const [checklist, setChecklist] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() {
    try {
      const [auditData, websiteData, issueData] = await Promise.all([
        get<{ items: any[] }>("/api/seo-audits?pageSize=100"),
        get<{ items: any[] }>("/api/websites?pageSize=50"),
        get<{ items: any[]; activeBySeverity: Record<string, number> }>("/api/seo-issues?pageSize=100"),
      ]);
      setAudits(auditData.items ?? []);
      setIssues(issueData.items ?? []);
      setActiveBySeverity(issueData.activeBySeverity);
      const websites = websiteData.items ?? [];
      setSites(websites);
      setWebsiteId(id => id || websites[0]?.id || "");
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  async function runAudit() {
    if (!websiteId) return; setRunning(true); setError(null); setRunResult(null);
    try { const r = await post<any>("/api/seo-audits/run", { website_id: websiteId, max_pages: 10 }); setRunResult(r.summary); await load(); }
    catch (e:any) { setError(e.message); } finally { setRunning(false); }
  }
  async function loadChecklist() {
    if (!websiteId) return; setError(null);
    try { const r:any = await get('/api/indexing/checklist/' + encodeURIComponent(websiteId)); setChecklist(r); }
    catch(e:any){ setError(e.message); }
  }
  function detailText(v:any){ if(!v) return ""; try{ const o=typeof v==="string"?JSON.parse(v):v; return o.title ? o.title + (o.description?": "+o.description:"") : JSON.stringify(o); } catch { return String(v); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  const counts: Record<string, number> = { info: 0, warning: 0, error: 0, critical: 0 };
  audits.forEach((a: any) => { if (a.severity in counts) counts[a.severity] += 1; });
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)", gap:"var(--space-3)", flexWrap:"wrap" }}>
        <div><h1>Technical SEO</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Real crawl checks: sitemap, robots, titles/meta, headings, canonicals, broken links, noindex, image alt.</p></div>
        <div style={{display:"flex",gap:"var(--space-2)",alignItems:"center"}}>
          <select value={websiteId} onChange={e=>setWebsiteId(e.target.value)} style={{padding:"8px 10px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
            <option value="">Select website</option>
            {sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Button onClick={runAudit} disabled={running || !websiteId}>{running?"Running audit...":"Run audit"}</Button>
          <Button variant="secondary" onClick={loadChecklist} disabled={!websiteId}>Indexing checklist</Button>
        </div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {!websiteId && sites.length===0 && <Alert variant="info">No websites found. Add a website first, then run an audit.</Alert>}
      {runResult && <Alert variant="success">Audit complete: score {runResult.score}/100, {runResult.pagesCrawled} pages crawled, {runResult.issueCount} issues ({runResult.critical} critical, {runResult.errors} errors, {runResult.warnings} warnings). Heuristic score, not a Google ranking score.</Alert>}
      <AnimatedDonut
        title="Active issues by severity"
        description="Open and in-progress issues across all managed websites"
        totalLabel="Active issues"
        segments={severityLabels.map(label => ({ ...label, value: activeBySeverity?.[label.id] ?? 0 }))}
        message={activeBySeverity ? undefined : "Issue counts could not be loaded."}
      />
      {checklist && <Card><CardBody><CardHeader title="Indexing readiness checklist (real data)" />
        <p style={{fontSize:12,color:"var(--color-text-secondary)",marginBottom:8}}>{(checklist.notes||[])[0]}</p>
        <p style={{fontSize:13,marginBottom:12}}>Passed: {checklist.summary?.passed}/{checklist.summary?.total} | Ready for indexing review: {String(checklist.summary?.readyForIndexingReview)}</p>
        <div className="table-wrapper"><DataTable columns={[{key:"label",label:"Check"},{key:"ok",label:"Status"},{key:"detail",label:"Detail"}]} data={checklist.items||[]} renderCell={(v:any,col:string)=> col==="ok" ? <Badge variant={v?"success":"warning"}>{v?"OK":"Missing"}</Badge> : <span style={{fontSize:12}}>{String(v ?? "")}</span>} /></div>
      </CardBody></Card>}
      <div className="metrics-grid">
        <MetricCard label="Info" value={counts.info} />
        <MetricCard label="Warnings" value={counts.warning} />
        <MetricCard label="Errors" value={counts.error} />
        <MetricCard label="Critical" value={counts.critical} />
      </div>
      <Card><CardBody><CardHeader title="Tracked SEO issues (persisted)" /><div className="table-wrapper">
        {issues.length === 0 ? (<EmptyState title="No tracked issues" description="Run a technical SEO audit to store real crawl issues." />) : (
          <DataTable columns={[
            { key: "url", label: "URL" }, { key: "issue_type", label: "Issue" }, { key: "severity", label: "Severity" }, { key: "status", label: "Status" }, { key: "recommendation", label: "Recommendation" },
          ]} data={issues} renderCell={(value, col: string) => { if (col === "severity") return <Badge variant={value === "critical" || value === "error" ? "error" : value === "warning" ? "warning" : "info"}>{String(value)}</Badge>; if (col === "status") return <Badge variant={value === "resolved" ? "success" : value === "open" ? "warning" : "neutral"}>{String(value)}</Badge>; return <span style={{fontSize:12,wordBreak:"break-word"}}>{String(value ?? "")}</span>; }} />
        )}
      </div></CardBody></Card>
      <div style={{height:"var(--space-4)"}} />
      <Card><CardBody><CardHeader title="SEO audit findings (latest crawl records)" /><div className="table-wrapper">
        {audits.length === 0 ? (<EmptyState title="No audit findings" description="Run a technical SEO audit to surface issues." />) : (
          <DataTable columns={[
            { key: "url", label: "URL" }, { key: "check_name", label: "Check" }, { key: "severity", label: "Severity" }, { key: "detail", label: "Detail" },
          ]} data={audits} renderCell={(value, col: string) => { if (col === "severity") return <Badge variant={value === "critical" || value === "error" ? "error" : value === "warning" ? "warning" : "info"}>{String(value)}</Badge>; if (col === "detail") return <span style={{fontSize:12}}>{detailText(value)}</span>; if (col==="url") return <span style={{fontSize:12,wordBreak:"break-all"}}>{String(value||"")}</span>; return String(value ?? ""); }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
