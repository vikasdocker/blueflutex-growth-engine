import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { OverviewSearchShare } from "../components/OverviewSearchShare";
import { Card, CardBody, CardHeader, MetricCard, EmptyState, Alert, Button, Spinner, DataTable, Badge } from "../components/ui";
import { get } from "../lib/api";
export default function Overview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [activity, setActivity] = useState<any[]>([]);
  const [failedRuns, setFailedRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!user) { navigate("/login"); return; }
    Promise.all([
      get<any>("/api/overview/summary").catch(()=>null),
      get<{ items: any[] }>("/api/analytics?pageSize=1").catch(() => ({ items: [] })),
      get<{ items: any[] }>("/api/activity?pageSize=8").catch(() => ({ items: [] })),
      get<{ items: any[] }>("/api/automation-runs?pageSize=20").catch(() => ({ items: [] })),
    ])
      .then(([sum, analytics, act, runs]) => {
        setSummary(sum);
        const latest = analytics.items?.[0] ?? sum?.latestAnalytics ?? {};
        setStats({ websites: sum?.totals?.websites ?? 0, impressions: latest.impressions ?? 0, clicks: latest.clicks ?? 0, ctr: latest.ctr ?? 0, position: latest.position ?? 0, indexed: latest.indexed_pages ?? 0 });
        setActivity(act.items ?? []);
        setFailedRuns((runs.items ?? []).filter((r:any)=>r.status==="failed").slice(0,5));
      })
      .catch((err: any) => setError(err.message)).finally(() => setLoading(false));
  }, [user, navigate]);
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  if (error) return <Alert variant="error">Failed to load overview: {error}</Alert>;
  return (<>
      <div style={{ marginBottom: "var(--space-8)" }}>
        <h1>Overview</h1>
        <p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Real aggregated performance/status across managed websites (no fake metrics).</p>
      </div>
      <OverviewSearchShare data={summary?.searchShare} />
      <div className="metrics-grid">
        <MetricCard label="Managed websites" value={stats?.websites ?? 0} />
        <MetricCard label="Keywords" value={summary?.totals?.keywords ?? 0} />
        <MetricCard label="Published docs" value={summary?.totals?.content_documents ?? 0} />
        <MetricCard label="Open SEO issues" value={summary?.totals?.open_seo_issues ?? 0} />
        <MetricCard label="Enabled jobs" value={summary?.totals?.enabled_jobs ?? 0} />
        <MetricCard label="Search clicks (latest)" value={Number(stats?.clicks ?? 0).toLocaleString()} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-5)" }}>
        <Card><CardBody><CardHeader title="Recent SEO activities" />
          {activity.length===0 ? <EmptyState title="No recent activities" description="Real activity appears after audits/sync/actions." /> : (
            <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
              {activity.map((a:any)=>(<div key={a.id} style={{fontSize:12,borderBottom:"1px solid var(--color-border)",paddingBottom:6}}>
                <div><strong>{String(a.action||"")}</strong> <span style={{color:"var(--color-text-secondary)"}}>{String(a.target||"")}</span></div>
                <div style={{color:"var(--color-text-tertiary)"}}>{String(a.timestamp||"")}</div>
              </div>))}
            </div>
          )}
        </CardBody></Card>
        <Card><CardBody><CardHeader title="Failed automation runs" />
          {failedRuns.length===0 ? <EmptyState title="No failed runs" description="No failed automation runs recorded." /> : (
            <div style={{display:"flex",flexDirection:"column",gap:"8px"}}>
              {failedRuns.map((r:any)=>(<div key={r.id} style={{fontSize:12,borderBottom:"1px solid var(--color-border)",paddingBottom:6}}>
                <div><strong>{String(r.job_id||r.id)}</strong></div>
                <div style={{color:"var(--color-text-secondary)"}}>{String(r.error_message||"Failed")}</div>
              </div>))}
            </div>
          )}
        </CardBody></Card>
      </div>
      <div style={{ marginTop: "var(--space-6)" }}>
        <Card><CardBody><CardHeader title="Per-site status (real)" />
          {!summary?.sites?.length ? <EmptyState title="No sites" description="Add a website to see status." /> : (
            <div className="table-wrapper"><DataTable columns={[{key:"name",label:"Site"},{key:"domain",label:"Domain"},{key:"keywords",label:"Keywords"},{key:"published_docs",label:"Published"},{key:"open_issues",label:"Open issues"}]} data={summary.sites} renderCell={(v:any,col:string)=> col==="open_issues" ? <Badge variant={Number(v)>0?"warning":"success"}>{String(v)}</Badge> : <span style={{fontSize:12}}>{String(v ?? "")}</span>} /></div>
          )}
          <div style={{marginTop:"var(--space-4)", fontSize:12, color:"var(--color-text-secondary)"}}>
            Last Google sync: {summary?.latest?.last_google_sync_at || "—"} | Last SEO audit: {summary?.latest?.last_seo_audit_at || "—"}
          </div>
        </CardBody></Card>
      </div>
      <div style={{ marginTop: "var(--space-6)" }}><div className="btn-group"><Button onClick={() => navigate("/domain-research")}>Research a Domain</Button><Button variant="secondary" onClick={() => navigate("/websites")}>Manage Websites</Button></div></div>
    </>
  );
}
