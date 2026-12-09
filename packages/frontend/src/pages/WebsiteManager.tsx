import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Input, Select, Alert, EmptyState, Spinner, DataTable, Badge } from "../components/ui";
import { get, post, patch, del } from "../lib/api";
export default function WebsiteManager() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [websites, setWebsites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", domain: "", repository_url: "", sitemap_url: "", search_console_property: "" });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const data = await get<{ items: any[] }>("/api/websites?pageSize=100"); setWebsites(data.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  async function handleSubmit(e: React.FormEvent) { e.preventDefault(); try { await post("/api/websites", form); setMsg("Website added"); setOpen(false); setForm({ name: "", domain: "", repository_url: "", sitemap_url: "", search_console_property: "" }); load(); } catch (e: any) { setError(e.message); } }
  async function toggleStatus(w: any) { try { await patch(`/api/websites/${w.id}`, { status: w.status === "active" ? "disabled" : "active" }); load(); } catch (e: any) { setError(e.message); } }
  async function remove(id: string) { if (!confirm("Remove this website?")) return; try { await del(`/api/websites/${id}`); setMsg("Website removed"); load(); } catch (e: any) { setError(e.message); } }
  async function runAudit(id: string) { setError(null); setMsg(null); try { const r:any = await post('/api/seo-audits/run', { website_id: id, max_pages: 10 }); setMsg(`Audit complete: score ${r.summary?.score ?? 0}/100, ${r.summary?.issueCount ?? 0} issues (real crawl).`); } catch (e:any) { setError(e.message); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Website Manager</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Configure and manage independent website properties.</p></div>
        <Button onClick={() => setOpen(true)}>Add Website</Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {msg && <Alert variant="success">{msg}</Alert>}
      <Card><CardBody><CardHeader title="Managed websites" /><div className="table-wrapper">
        {websites.length === 0 ? (<EmptyState title="No websites configured" description="Add your first website to begin tracking SEO performance." action={<Button onClick={() => setOpen(true)}>Add Website</Button>} />) : (
          <DataTable columns={[
            { key: "name", label: "Name" }, { key: "domain", label: "Domain" }, { key: "status", label: "Status" }, { key: "publishing_method", label: "Publishing" }, { key: "actions", label: "Actions" },
          ]} data={websites} renderCell={(value, col: string, row: any) => {
            if (col === "status") return <Badge variant={value === "active" ? "success" : "error"}>{String(value)}</Badge>;
            if (col === "actions") return (<div style={{ display: "flex", gap: "var(--space-2)" }}><Button variant="ghost" size="sm" onClick={() => toggleStatus(row)}>{row.status === "active" ? "Disable" : "Enable"}</Button><Button variant="danger" size="sm" onClick={() => remove(row.id)}>Remove</Button></div>);
            return String(value);
          }} />
        )}
      </div></CardBody></Card>
      {open && (<div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.3)", zIndex: 50, display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Card style={{ width: 480, maxWidth: "90vw" }}><CardBody style={{ padding: "var(--space-6)" }}>
          <CardHeader title="Add website" /><form onSubmit={handleSubmit} style={{ marginTop: "var(--space-5)" }}>
            <Input label="Name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <Input label="Domain" required value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} helper="e.g. https://plainly.blueflutex.in" />
            <Input label="Repository URL" value={form.repository_url} onChange={(e) => setForm({ ...form, repository_url: e.target.value })} helper="Optional GitHub repository" />
            <Input label="Sitemap URL" value={form.sitemap_url} onChange={(e) => setForm({ ...form, sitemap_url: e.target.value })} helper="Optional sitemap URL" />
            <Input label="Search Console property" value={form.search_console_property} onChange={(e) => setForm({ ...form, search_console_property: e.target.value })} helper="Optional GSC property ID" />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "var(--space-2)", marginTop: "var(--space-6)" }}>
              <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Add website</Button>
            </div>
          </form></CardBody></Card>
      </div>)}
    </>
  );
}
