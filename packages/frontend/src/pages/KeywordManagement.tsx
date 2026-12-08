import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge } from "../components/ui";
import { get } from "../lib/api";
export default function KeywordManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [keywords, setKeywords] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const data = await get<{ items: any[] }>("/api/keywords?pageSize=100"); setKeywords(data.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Keyword Management</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Research and track keyword opportunities per website.</p></div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Card><CardBody><CardHeader title="Keywords" /><div className="table-wrapper">
        {keywords.length === 0 ? (<EmptyState title="No keywords" description="Add keyword research records to begin clustering opportunities." />) : (
          <DataTable columns={[
            { key: "term", label: "Term" }, { key: "intent", label: "Intent" }, { key: "status", label: "Status" }, { key: "source", label: "Source" },
          ]} data={keywords} renderCell={(value, col: string) => { if (col === "status") return <Badge variant={value === "published" ? "success" : value === "rejected" ? "error" : "neutral"}>{String(value)}</Badge>; return String(value); }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
