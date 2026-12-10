import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { AnimatedDonut } from "../components/AnimatedDonut";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge } from "../components/ui";
import { get, post } from "../lib/api";
const intentLabels = [
  { id: "informational", name: "Informational" },
  { id: "navigational", name: "Navigational" },
  { id: "commercial", name: "Commercial" },
  { id: "transactional", name: "Transactional" },
];

export default function KeywordManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [keywords, setKeywords] = useState<any[]>([]);
  const [countsByIntent, setCountsByIntent] = useState<Record<string, number>>();
  const [sites, setSites] = useState<any[]>([]);
  const [websiteId, setWebsiteId] = useState("");
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string|null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() {
    try {
      const [keywordData, websiteData] = await Promise.all([
        get<{ items: any[]; countsByIntent: Record<string, number> }>("/api/keywords?pageSize=100"),
        get<{ items: any[] }>("/api/websites?pageSize=50"),
      ]);
      setKeywords(keywordData.items ?? []);
      setCountsByIntent(keywordData.countsByIntent);
      const websites = websiteData.items ?? [];
      setSites(websites);
      setWebsiteId(id => id || websites[0]?.id || "");
    } catch (e: any) { setError(e.message); }
    finally { setLoading(false); }
  }
  async function discover(){ if(!websiteId) return; setRunning(true); setError(null); setMsg(null); try{ const r:any = await post('/api/keywords/discover',{website_id:websiteId, days:28, limit:50}); setMsg(`Imported real GSC queries for ${r.site}: ${r.inserted} new, ${r.updated} existing (${r.rows} rows, ${r.start}..${r.end}). No volume/difficulty fabricated.`); await load(); } catch(e:any){ setError(e.message); } finally { setRunning(false); } }
  async function autoCluster(){ if(!websiteId) return; setRunning(true); setError(null); setMsg(null); try{ const r:any = await post('/api/clusters/auto',{website_id:websiteId}); setMsg(`Clustered ${r.assigned} keywords into ${r.createdClusters} new clusters (total keywords ${r.totalKeywords}). ${r.note||''}`); await load(); } catch(e:any){ setError(e.message); } finally { setRunning(false); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)", gap:"var(--space-3)", flexWrap:"wrap" }}>
        <div><h1>Keyword Management</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Real GSC query discovery; no fake volume/difficulty.</p></div>
        <div style={{display:"flex",gap:"var(--space-2)",alignItems:"center"}}>
          <select value={websiteId} onChange={e=>setWebsiteId(e.target.value)} style={{padding:"8px 10px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
            <option value="">Select website</option>
            {sites.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Button onClick={discover} disabled={running||!websiteId}>{running?"Working...":"Import GSC queries"}</Button>
          <Button variant="secondary" onClick={autoCluster} disabled={running||!websiteId}>Auto-cluster</Button>
        </div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {msg && <Alert variant="success">{msg}</Alert>}
      <AnimatedDonut
        title="Keywords by intent"
        description="Saved intent labels across all managed websites. New Search Console imports default to Informational."
        totalLabel="Tracked keywords"
        segments={intentLabels.map(label => ({ ...label, value: countsByIntent?.[label.id] ?? 0 }))}
        message={countsByIntent ? undefined : "Keyword counts could not be loaded."}
      />
      <Card><CardBody><CardHeader title="Keywords" /><div className="table-wrapper">
        {keywords.length === 0 ? (<EmptyState title="No keywords" description="Add keyword research records to begin clustering opportunities." />) : (
          <DataTable columns={[
            { key: "term", label: "Term" }, { key: "intent", label: "Intent" }, { key: "status", label: "Status" }, { key: "source", label: "Source" }, { key:"impressions", label:"Impr." }, { key:"clicks", label:"Clicks" }, { key:"position", label:"Pos." }, { key:"opportunity_score", label:"Opportunity" },
          ]} data={keywords} renderCell={(value, col: string) => { if (col === "status") return <Badge variant={value === "published" ? "success" : value === "rejected" ? "error" : "neutral"}>{String(value)}</Badge>; if (col==="position" && value!=null) return Number(value).toFixed(1); if (col==="opportunity_score" && value!=null) return <Badge variant={Number(value)>=50?"warning":"neutral"}>{String(value)}</Badge>; return value==null?"":String(value); }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
