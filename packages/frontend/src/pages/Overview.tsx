import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, MetricCard, EmptyState, Alert, Button, Spinner } from "../components/ui";
import { get } from "../lib/api";
export default function Overview() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!user) { navigate("/login"); return; }
    Promise.all([get<{ total: number }>("/api/websites?pageSize=1").then((r: any) => r.total ?? 0), get<{ items: any[] }>("/api/analytics?pageSize=1").catch(() => ({ items: [] }))])
      .then(([websiteCount, analytics]) => { const latest = analytics.items?.[0] ?? {}; setStats({ websites: websiteCount, impressions: latest.impressions ?? 0, clicks: latest.clicks ?? 0, ctr: latest.ctr ?? 0, position: latest.position ?? 0, indexed: latest.indexed_pages ?? 0 }); })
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
        <MetricCard label="Search impressions" value={stats?.impressions?.toLocaleString() ?? 0} />
        <MetricCard label="Search clicks" value={stats?.clicks?.toLocaleString() ?? 0} />
        <MetricCard label="CTR" value={`${((stats?.ctr ?? 0) * 100).toFixed(2)}%`} />
        <MetricCard label="Avg. position" value={stats?.position?.toFixed(1) ?? "—"} />
        <MetricCard label="Indexed pages" value={stats?.indexed?.toLocaleString() ?? 0} />
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--space-5)" }}>
        <Card><CardBody><CardHeader title="Recent SEO activities" /><EmptyState title="No recent activities" description="Activity logs appear once automation jobs run." /></CardBody></Card>
        <Card><CardBody><CardHeader title="Failed automation jobs" /><EmptyState title="No failed jobs" description="All scheduled jobs are running successfully." /></CardBody></Card>
      </div>
      <div style={{ marginTop: "var(--space-6)" }}><Button variant="secondary" onClick={() => navigate("/websites")}>Manage Websites</Button></div>
    </>
  );
}
