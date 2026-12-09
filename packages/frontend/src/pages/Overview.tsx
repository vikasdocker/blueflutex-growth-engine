import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, MetricCard, EmptyState, Alert, Button, Spinner } from "../components/ui";
import { get } from "../lib/api";
export default function Overview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [activity, setActivity] = useState<any[]>([]);
  const [failedRuns, setFailedRuns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!user) { navigate("/login"); return; }
    Promise.all([
      get<{ total: number }>("/api/websites?pageSize=1").then((r: any) => r.total ?? 0),
      get<{ items: any[] }>("/api/analytics?pageSize=1").catch(() => ({ items: [] })),
      get<{ items: any[] }>("/api/activity?pageSize=8").catch(() => ({ items: [] })),
      get<{ items: any[] }>("/api/automation-runs?pageSize=20").catch(() => ({ items: [] })),
    ])
      .then(([websiteCount, analytics, act, runs]) => {
        const latest = analytics.items?.[0] ?? {};
        setStats({ websites: websiteCount, impressions: latest.impressions ?? 0, clicks: latest.clicks ?? 0, ctr: latest.ctr ?? 0, position: latest.position ?? 0, indexed: latest.indexed_pages ?? 0 });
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
        <p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Organic performance across all managed websites.</p>
      </div>
      <div className="metrics-grid">
        <MetricCard label="Managed websites" value={stats?.websites ?? 0} />
        <MetricCard label="Search impressions" value={Number(stats?.impressions ?? 0).toLocaleString()} />
        <MetricCard label="Search clicks" value={Number(stats?.clicks ?? 0).toLocaleString()} />
        <MetricCard label="CTR" value={`${((Number(stats?.ctr ?? 0)) * 100).toFixed(2)}%`} />
        <MetricCard label="Avg. position" value={stats?.position != null ? Number(stats.position).toFixed(1) : "—"} />
        <MetricCard label="Indexed pages" value={Number(stats?.indexed ?? 0).toLocaleString()} />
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
      <div style={{ marginTop: "var(--space-6)" }}><Button variant="secondary" onClick={() => navigate("/websites")}>Manage Websites</Button></div>
    </>
  );
}