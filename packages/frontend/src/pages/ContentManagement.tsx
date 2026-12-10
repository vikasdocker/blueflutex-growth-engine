import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge } from "../components/ui";
import { get, post } from "../lib/api";

export default function ContentManagement() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [docs, setDocs] = useState<any[]>([]);
  const [ideas, setIdeas] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  const [websiteId, setWebsiteId] = useState("");
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [links, setLinks] = useState<any>(null);
  const [linkSite, setLinkSite] = useState("");
  const [brief, setBrief] = useState<any>(null);
  const [briefSite, setBriefSite] = useState("");
  const [briefTerm, setBriefTerm] = useState("");

  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);

  async function load() {
    try {
      const [d, w, i] = await Promise.all([
        get<{ items: any[] }>("/api/content-documents?pageSize=100"),
        get<{ items: any[] }>("/api/websites?pageSize=50"),
        get<{ items: any[] }>("/api/content-ideas?pageSize=100"),
      ]);
      setDocs(d.items ?? []); setIdeas(i.items ?? []);
      const ws = w.items ?? []; setSites(ws); if (!websiteId && ws[0]) setWebsiteId(ws[0].id);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }

  async function generateIdeas() {
    if (!websiteId) return; setRunning(true); setError(null); setMsg(null);
    try {
      const r: any = await post("/api/content-ideas/generate", { website_id: websiteId, limit: 10 });
      setMsg(`Generated ${r.created} content ideas from real GSC keywords (${r.skipped} skipped). No AI/fake data.`);
      await load();
    } catch (e: any) { setError(e.message); } finally { setRunning(false); }
  }

  async function createDraft(idea: any) {
    setError(null); setMsg(null);
    try {
      const slug = String(idea.title || "draft").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
      await post("/api/content-documents", {
        website_id: idea.website_id, cluster_id: idea.cluster_id, title: idea.title, seo_title: idea.title,
        seo_description: String(idea.description || "").slice(0, 155), slug, status: "draft",
        body_md: `# ${idea.title}\n\n## Intent\n${idea.intent}\n\n## Source (real data)\n${idea.description || ""}\n\n## Outline\n- Intro\n- Key sections based on the query\n- FAQs\n- Internal links to related pages\n`,
        target_keywords: [], quality_checks: { source: "real-gsc-keyword", generated_by: "template" },
      });
      setMsg("Draft document created from idea."); await load();
    } catch (e: any) { setError(e.message); }
  }

  async function generateDraft(idea: any) {
    setError(null); setMsg(null); setRunning(true);
    try {
      const r: any = await post("/api/content-generate", { idea_id: idea.id });
      setMsg("AI draft generated via Zynx (" + (r.model || "model") + "). Review before publishing.");
      await load();
    } catch (e: any) { setError(e.message); } finally { setRunning(false); }
  }
  async function qualityCheck(doc: any) {
    setError(null); setMsg(null);
    try {
      const r: any = await post("/api/content-documents/" + doc.id + "/quality-check", {});
      setMsg("Quality check: " + r.score + "/100" + (r.issues?.length ? " (" + r.issues.length + " issues)" : " (no issues)"));
      await load();
    } catch (e: any) { setError(e.message); }
  }
  async function publishToGithub(doc: any) {
    setError(null); setMsg(null);
    try {
      const r: any = await post("/api/content-publish/github", { content_document_id: doc.id });
      setMsg("Published to GitHub: " + (r.repository || "") + " (" + (r.path || "") + ")");
      await load();
    } catch (e: any) { setError(e.message); }
  }
  async function distPack(doc:any) {
    setError(null); setMsg(null);
    try {
      const r:any = await get('/api/distribution/pack/' + doc.id);
      const text = ['LinkedIn:', r.pack.linkedin, '', 'X:', r.pack.x, '', 'Newsletter subject: ' + (r.pack.newsletter?.subject || '')].join(String.fromCharCode(10));
      try { await navigator.clipboard?.writeText(text); } catch {}
      setMsg('Distribution pack ready (copied to clipboard when allowed).');
      console.log('distribution-pack', r);
    } catch(e:any){ setError(e.message); }
  }
  async function suggestLinks() {
    if (!linkSite) return; setError(null); setMsg(null);
    try { const r:any = await post('/api/internal-links/suggest', { website_id: linkSite, max_pages: 6 }); setLinks(r); setMsg('Internal link suggestions ready.'); }
    catch(e:any){ setError(e.message); }
  }
  async function generateBrief() {
    if (!briefSite || !briefTerm.trim()) return; setError(null); setMsg(null);
    try { const r:any = await post('/api/content-brief/generate', { website_id: briefSite, term: briefTerm.trim() }); setBrief(r); setMsg('Content brief generated (real data).'); }
    catch(e:any){ setError(e.message); }
  }

  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)", gap:"var(--space-3)", flexWrap:"wrap" }}>
        <div><h1>Content Management</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Ideas from real GSC keywords, then draft docs (no fake AI content).</p></div>
        <div style={{display:"flex",gap:"var(--space-2)",alignItems:"center"}}>
          <select value={websiteId} onChange={e=>setWebsiteId(e.target.value)} style={{padding:"8px 10px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
            <option value="">Select website</option>
            {sites.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <Button onClick={generateIdeas} disabled={running||!websiteId}>{running?"Working...":"Generate ideas from GSC keywords"}</Button>
        </div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {msg && <Alert variant="success">{msg}</Alert>}
      <Card><CardBody><CardHeader title="Content ideas (real keyword data)" /><div className="table-wrapper">
        {ideas.length === 0 ? (<EmptyState title="No content ideas" description="Import GSC keywords, then generate ideas." />) : (
          <DataTable columns={[
            { key: "title", label: "Title" }, { key: "intent", label: "Intent" }, { key: "priority", label: "Priority" }, { key: "status", label: "Status" }, { key: "actions", label: "Action" },
          ]} data={ideas} renderCell={(value: any, col: string, row: any) => {
            if (col === "status") return <Badge variant={value === "published" ? "success" : "neutral"}>{String(value)}</Badge>;
            if (col === "actions") return <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><Button variant="ghost" size="sm" onClick={() => createDraft(row)}>Template draft</Button><Button variant="secondary" size="sm" disabled={running} onClick={() => generateDraft(row)}>AI draft (Zynx)</Button></div>;
            if (col === "title") return <span style={{fontSize:12}}>{String(value)}</span>;
            return String(value ?? "");
          }} />
        )}
      </div></CardBody></Card>
      <div style={{height:"var(--space-4)"}} />
      <Card><CardBody><CardHeader title="Content documents" /><div className="table-wrapper">
        {docs.length === 0 ? (<EmptyState title="No content" description="Create a draft from an idea." />) : (
          <DataTable columns={[
            { key: "title", label: "Title" }, { key: "status", label: "Status" }, { key: "quality_score", label: "Quality" }, { key: "slug", label: "Slug" }, { key: "actions", label: "Action" },
          ]} data={docs} renderCell={(value: any, col: string, row: any) => {
            if (col === "status") return <Badge variant={value === "published" ? "success" : value === "draft" ? "neutral" : "info"}>{String(value)}</Badge>;
            if (col === "quality_score") return value == null ? <span style={{color:"var(--color-text-tertiary)"}}>Not checked</span> : <Badge variant={Number(value)>=80?"success":Number(value)>=50?"warning":"error"}>{String(value)}/100</Badge>;
            if (col === "actions") return <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><Button variant="ghost" size="sm" onClick={() => qualityCheck(row)}>Quality check</Button><Button variant="secondary" size="sm" onClick={() => publishToGithub(row)}>Publish to GitHub</Button><Button variant="ghost" size="sm" onClick={() => distPack(row)}>Distribution pack</Button></div>;
            return <span style={{fontSize:12}}>{String(value ?? "")}</span>;
          }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
