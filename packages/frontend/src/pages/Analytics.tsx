// Analytics — integration status + historical reporting
import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { AnalyticsTrends } from "../components/AnalyticsTrends";
import { OverviewSearchShare, type WebsiteSearchShare } from "../components/OverviewSearchShare";
import {
  Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable,
} from "../components/ui";
import { get, post } from "../lib/api";

export default function Analytics() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [searchShare, setSearchShare] = useState<WebsiteSearchShare>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trendRefresh, setTrendRefresh] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) { navigate("/login"); return; }
    load();
  }, [user, navigate]);

  async function runSync() {
    setSyncing(true); setSyncMsg(null); setError(null);
    try {
      const r = await post<any>("/api/sync/google", { provider: "all" });
      const errs = (r.errors||[]).length;
      setSyncMsg(`Sync complete. GSC sites: ${(r.gsc||[]).length}, GA4 sites: ${(r.ga4||[]).length}, errors: ${errs}.`);
      await load();
      setTrendRefresh(value => value + 1);
    } catch(e:any) { setError(e.message); } finally { setSyncing(false); }
  }
  async function load() {
    try {
      const [intData, snapData, shareData] = await Promise.all([
        get<{ items: any[] }>("/api/integrations?pageSize=100"),
        get<{ items: any[] }>("/api/analytics?pageSize=100"),
        get<WebsiteSearchShare>("/api/overview/search-share").catch(() => undefined),
      ]);
      setIntegrations(intData.items ?? []);
      setSnapshots(snapData.items ?? []);
      setSearchShare(shareData);
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }

  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;

  const gsc = integrations.find((i: any) => i.provider === "google_search_console");
  const ga4 = integrations.find((i: any) => i.provider === "google_analytics");
  const bing = integrations.find((i: any) => i.provider === "bing_webmaster");

  const cards = [
    { key: "google_search_console", label: "Google Search Console", data: gsc },
    { key: "google_analytics", label: "Google Analytics 4", data: ga4 },
    { key: "bing_webmaster", label: "Bing Webmaster Tools", data: bing },
  ];

  const statusDot = (status: string) => <span className={`status-dot ${status === "connected" ? "connected" : status === "error" ? "error" : "disconnected"}`}></span>;

  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div>
          <h1>Analytics</h1>
          <p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Review daily performance, historical snapshots, and integration status.</p>
        </div>
      </div>

      <div style={{ marginBottom: "var(--space-4)" }}><Button variant="secondary" onClick={runSync} disabled={syncing}>{syncing ? "Syncing..." : "Run Google sync now"}</Button></div>
      {syncMsg && <Alert variant="success">{syncMsg}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}

      <OverviewSearchShare data={searchShare} />

      <Card>
        <CardBody>
          <CardHeader title="Integration status" />
          <div style={{ display: "flex", gap: "var(--space-4)", flexWrap: "wrap" }}>
            {cards.map((c) => {
              const p = c.data;
              const status = p?.status ?? "disconnected";
              return (
                <div key={c.key} style={{ flex: 1, minWidth: 200, padding: "var(--space-4)", background: "var(--color-bg-secondary)", borderRadius: "var(--radius-md)", border: "1px solid var(--color-border)" }}>
                  <div className="small" style={{ color: "var(--color-text-tertiary)" }}>{c.label}</div>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", marginTop: "var(--space-2)" }}>
                    {statusDot(status)} <span style={{ fontWeight: 600 }}>{status}</span>
                  </div>
                  {status !== "connected" && (
                    <div style={{ marginTop: "var(--space-2)", fontSize: "12px", color: "var(--color-text-secondary)" }}>Connect to import metrics.</div>
                  )}
                </div>
              );
            })}
          </div>
        </CardBody>
      </Card>

      <AnalyticsTrends refreshKey={trendRefresh} />

      <Card>
        <CardBody>
          <CardHeader title="Historical snapshots (last 100)" />
          <div className="table-wrapper">
            {snapshots.length === 0 ? (
              <EmptyState title="No analytics data" description="Connect GSC/GA4/Bing and run a sync to populate snapshots." />
            ) : (
              <DataTable
                columns={[
                  { key: "date", label: "Date" }, { key: "source", label: "Source" }, { key: "impressions", label: "Impressions" }, { key: "clicks", label: "Clicks" }, { key: "ctr", label: "CTR" }, { key: "position", label: "Avg Position" },
                ]}
                data={snapshots}
              />
            )}
          </div>
        </CardBody>
      </Card>
    </>
  );
}
