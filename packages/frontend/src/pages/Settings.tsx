import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, DataTable, Badge, Spinner } from "../components/ui";
import { get } from "../lib/api";
export default function Settings() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const data = await get<{ items: any[] }>("/api/integrations?pageSize=100"); setIntegrations(data.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Settings</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>API connections, credential management, and global automation settings.</p></div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Card><CardBody><CardHeader title="API connections" />
        <p style={{ color: "var(--color-text-secondary)", marginBottom: "var(--space-4)", fontSize: "14px" }}>Credentials are stored encrypted server-side and never exposed to the frontend.</p>
        <div className="table-wrapper">
          {integrations.length === 0 ? (<EmptyState title="No integrations configured" description="Connect GSC, GA4, Bing Webmaster, or GitHub." />) : (
            <DataTable columns={[
              { key: "provider", label: "Provider" }, { key: "status", label: "Status" }, { key: "last_sync_at", label: "Last sync" },
            ]} data={integrations} renderCell={(value, col: string) => { if (col === "status") return <Badge variant={value === "connected" ? "success" : value === "error" ? "error" : "neutral"}>{String(value)}</Badge>; return String(value ?? "—"); }} />
          )}
        </div>
      </CardBody></Card>
      <Card><CardBody><CardHeader title="Credential setup" />
        <p style={{ color: "var(--color-text-secondary)", fontSize: "14px", lineHeight: 1.6 }}>To connect a service, add the required secret via Cloudflare (wrangler secret put) and the platform will detect the integration. Supported: Google Search Console, Google Analytics 4, Bing Webmaster Tools, GitHub.</p>
      </CardBody></Card>
      <Card><CardBody><CardHeader title="Security" />
        <ul style={{ listStyle: "disc", paddingLeft: "var(--space-5)", color: "var(--color-text-secondary)", fontSize: "14px" }}>
          <li>Session-based auth with HttpOnly, Secure cookies.</li>
          <li>Passwords stored as salted hashes — never plaintext.</li>
          <li>OAuth tokens encrypted at rest; never logged.</li>
          <li>No auto-publish to production branches.</li>
        </ul>
      </CardBody></Card>
    </>
  );
}
