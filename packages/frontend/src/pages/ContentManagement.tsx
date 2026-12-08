import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge } from "../components/ui";
import { get } from "../lib/api";
export default function ContentManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [docs, setDocs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const data = await get<{ items: any[] }>("/api/content-documents?pageSize=100"); setDocs(data.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Content Management</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Drafts, editorial status, and publishing workflow.</p></div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Card><CardBody><CardHeader title="Content documents" /><div className="table-wrapper">
        {docs.length === 0 ? (<EmptyState title="No content" description="Create your first content draft." />) : (
          <DataTable columns={[
            { key: "title", label: "Title" }, { key: "status", label: "Status" }, { key: "slug", label: "Slug" }, { key: "created_at", label: "Created" },
          ]} data={docs} renderCell={(value, col: string) => { if (col === "status") return <Badge variant={value === "published" ? "success" : value === "draft" ? "neutral" : "info"}>{String(value)}</Badge>; return String(value); }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
