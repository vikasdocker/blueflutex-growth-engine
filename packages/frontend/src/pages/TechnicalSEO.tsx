import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge, MetricCard } from "../components/ui";
import { get } from "../lib/api";
export default function TechnicalSEO() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [audits, setAudits] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const data = await get<{ items: any[] }>("/api/seo-audits?pageSize=100"); setAudits(data.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  const counts: Record<string, number> = { info: 0, warning: 0, error: 0, critical: 0 };
  audits.forEach((a: any) => { if (a.severity in counts) counts[a.severity] += 1; });
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Technical SEO</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Sitemap, robots.txt, canonical, metadata, broken links, structured data.</p></div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <div className="metrics-grid">
        <MetricCard label="Info" value={counts.info} />
        <MetricCard label="Warnings" value={counts.warning} />
        <MetricCard label="Errors" value={counts.error} />
        <MetricCard label="Critical" value={counts.critical} />
      </div>
      <Card><CardBody><CardHeader title="SEO audit findings" /><div className="table-wrapper">
        {audits.length === 0 ? (<EmptyState title="No audit findings" description="Run a technical SEO audit to surface issues." />) : (
          <DataTable columns={[
            { key: "url", label: "URL" }, { key: "check", label: "Check" }, { key: "severity", label: "Severity" }, { key: "detail", label: "Detail" },
          ]} data={audits} renderCell={(value, col: string) => { if (col === "severity") return <Badge variant={value === "critical" || value === "error" ? "error" : value === "warning" ? "warning" : "info"}>{String(value)}</Badge>; return String(value); }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
