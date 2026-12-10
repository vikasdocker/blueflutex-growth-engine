import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, DataTable, Badge, Spinner } from "../components/ui";
import { get, post, patch, del } from "../lib/api";
export default function Settings() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userMsg, setUserMsg] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "viewer" });
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ name: "", email: "", role: "viewer" });
  const [pwId, setPwId] = useState<string | null>(null);
  const [pw, setPw] = useState("");
  const [googleStatus, setGoogleStatus] = useState<{connected:boolean; email?:string|null} | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ok:boolean;text:string} | null>(null);
  const [ghSite, setGhSite] = useState("");
  const [ghToken, setGhToken] = useState("");
  const [sites, setSites] = useState<any[]>([]);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() {
    try {
      const data = await get<{ items: any[] }>("/api/integrations?pageSize=100");
      setIntegrations(data.items ?? []);
      try { const w = await get<{items:any[]}>("/api/websites?pageSize=100"); setSites(w.items ?? []); } catch {}
      if (user?.role === "admin") {
        const u = await get<{ items: any[] }>("/api/users");
        setUsers(u.items ?? []);
        try { const g = await get<{connected:boolean; email?:string|null}>("/auth/google/status"); setGoogleStatus(g); } catch {}
      }
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }
  async function runGoogleSync() {
    setSyncing(true); setSyncMsg(null); setError(null);
    try {
      const r = await post<any>("/api/sync/google", { provider: "all" });
      const gsc = (r.gsc||[]).map((x:any)=>`${x.site}: ${x.upserted} rows`).join(", ") || "no GSC rows";
      const ga4 = (r.ga4||[]).map((x:any)=>`${x.site}: ${x.upserted} rows`).join(", ") || "no GA4 rows";
      const errs = (r.errors||[]).map((e:any)=>`${e.site||"google"} ${e.provider||""}: ${e.error}`).join(" | ");
      setSyncMsg({ ok: !!r.ok, text: `GSC: ${gsc}. GA4: ${ga4}.${errs ? " Errors: " + errs : ""}` });
      await load();
    } catch (e:any) { setSyncMsg({ ok:false, text: e.message }); }
    finally { setSyncing(false); }
  }
  async function createUser(e: React.FormEvent) {
    e.preventDefault(); setError(null); setUserMsg(null); setCreating(true);
    try {
      await post("/api/users", { email: form.email, password: form.password, name: form.name || undefined, role: form.role });
      setUserMsg("User created.");
      setForm({ name: "", email: "", password: "", role: "viewer" });
      const u = await get<{ items: any[] }>("/api/users");
      setUsers(u.items ?? []);
    } catch (e: any) { setError(e.message); } finally { setCreating(false); }
  }
  function startEdit(u:any){ setEditId(u.id); setEditForm({ name: u.name || "", email: u.email || "", role: u.role || "viewer" }); setPwId(null); setPw(""); }
  async function saveEdit(id:string){ setError(null); setUserMsg(null); try { await patch('/api/users/'+id, { name: editForm.name || null, email: editForm.email, role: editForm.role }); setUserMsg('User updated.'); setEditId(null); const u = await get<{ items: any[] }>('/api/users'); setUsers(u.items ?? []); await load(); } catch(e:any){ setError(e.message); } }
  async function resetPassword(id:string){ if(!pw || pw.length<8){ setError('Password must be at least 8 characters'); return; } setError(null); setUserMsg(null); try { await post('/api/users/'+id+'/reset-password', { password: pw }); setUserMsg('Password reset. User sessions invalidated.'); setPwId(null); setPw(''); } catch(e:any){ setError(e.message); } }
  async function deleteUser(u:any){ if(!confirm('Delete user ' + u.email + '? This cannot be undone.')) return; setError(null); setUserMsg(null); try { await del('/api/users/'+u.id); setUserMsg('User deleted.'); const r = await get<{ items: any[] }>('/api/users'); setUsers(r.items ?? []); } catch(e:any){ setError(e.message); } }
  async function transferOwnership(u:any){ if(!confirm('Transfer primary ownership/admin control to ' + u.email + '? Your role will become editor.')) return; setError(null); setUserMsg(null); try { const r:any = await post('/api/users/'+u.id+'/transfer-ownership', { confirm:true }); setUserMsg(r.message || 'Ownership transferred.'); await load(); } catch(e:any){ setError(e.message); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Settings</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>API connections, credential management, and global automation settings.</p></div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Card><CardBody><CardHeader title="API connections" />
        <p style={{ color: "var(--color-text-secondary)", marginBottom: "var(--space-4)", fontSize: "14px" }}>Credentials are stored encrypted server-side and never exposed to the frontend.</p>
        {user.role === "admin" && (
          <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", marginBottom: "var(--space-4)", flexWrap: "wrap" }}>
            <Button onClick={() => { window.location.href = "/auth/google/start"; }}>{googleStatus?.connected ? "Reconnect Google (GSC + GA4)" : "Connect Google (GSC + GA4)"}</Button>
            <span className="small">{googleStatus?.connected ? `Connected${googleStatus.email ? ` as ${googleStatus.email}` : ""}. Token stored encrypted server-side.` : "Uses OAuth. You will be asked to grant read-only Search Console/Analytics access."}</span>
          </div>
        )}
        {new URLSearchParams(window.location.search).get("google") === "connected" && <Alert variant="success">Google account connected. Token stored encrypted server-side.</Alert>}
        {new URLSearchParams(window.location.search).get("google") === "error" && <Alert variant="error">Google connection failed: {new URLSearchParams(window.location.search).get("reason") || "unknown error"}</Alert>}
        {user.role === "admin" && (
          <div style={{ marginBottom: "var(--space-4)" }}>
            <Button variant="secondary" onClick={runGoogleSync} disabled={syncing}>{syncing ? "Syncing..." : "Run Google sync now"}</Button>
          </div>
        )}
        {syncMsg && <Alert variant={syncMsg.ok ? "success" : "error"}>{syncMsg.text}</Alert>}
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
      {user.role === "admin" && (
        <Card><CardBody><CardHeader title="Users & access" />
          <p style={{ color: "var(--color-text-secondary)", marginBottom: "var(--space-4)", fontSize: "14px" }}>Add users and assign roles. Only admins can create users.</p>
          {userMsg && <Alert variant="success">{userMsg}</Alert>}
          <form onSubmit={createUser} style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: "var(--space-3)", marginBottom: "var(--space-5)" }}>
            <div className="input-group" style={{ marginBottom: 0 }}><label>Name</label><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name (optional)" /></div>
            <div className="input-group" style={{ marginBottom: 0 }}><label>Email <span style={{color:"var(--color-error)"}}>*</span></label><input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="user@example.com" /></div>
            <div className="input-group" style={{ marginBottom: 0 }}><label>Password <span style={{color:"var(--color-error)"}}>*</span></label><input type="password" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="Min 8 characters" /></div>
            <div className="input-group" style={{ marginBottom: 0 }}><label>Role</label><select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}><option value="viewer">Viewer</option><option value="editor">Editor</option><option value="admin">Admin</option></select></div>
            <div style={{ display: "flex", alignItems: "flex-end" }}><Button type="submit" disabled={creating}>{creating ? "Adding..." : "Add user"}</Button></div>
          </form>
          <div className="table-wrapper">
            {users.length === 0 ? <EmptyState title="No users found" description="Users you add will appear here." /> : (
              <DataTable columns={[{ key: "name", label: "Name" }, { key: "email", label: "Email" }, { key: "role", label: "Role" }, { key: "created_at", label: "Created" }, { key: "actions", label: "Actions" }]} data={users}
                renderCell={(value, col, row:any) => {
                  if (col === "name" && editId === row.id) return <input value={editForm.name} onChange={e=>setEditForm({...editForm,name:e.target.value})} placeholder="Name" />;
                  if (col === "email" && editId === row.id) return <input type="email" value={editForm.email} onChange={e=>setEditForm({...editForm,email:e.target.value})} />;
                  if (col === "role") return editId === row.id
                    ? <select value={editForm.role} onChange={e=>setEditForm({...editForm,role:e.target.value})}><option value="viewer">Viewer</option><option value="editor">Editor</option><option value="admin">Admin</option></select>
                    : <Badge variant={value === "admin" ? "info" : value === "editor" ? "success" : "neutral"}>{String(value)}</Badge>;
                  if (col === "actions") return <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                    {editId === row.id ? (<><Button size="sm" onClick={()=>saveEdit(row.id)}>Save</Button><Button size="sm" variant="secondary" onClick={()=>setEditId(null)}>Cancel</Button></>) : (<Button size="sm" variant="secondary" onClick={()=>startEdit(row)}>Edit</Button>)}
                    {pwId === row.id ? (<><input type="password" value={pw} onChange={e=>setPw(e.target.value)} placeholder="New password" style={{maxWidth:180}} /><Button size="sm" onClick={()=>resetPassword(row.id)}>Set</Button><Button size="sm" variant="secondary" onClick={()=>{setPwId(null); setPw('');}}>Cancel</Button></>) : (<Button size="sm" variant="ghost" onClick={()=>{setPwId(row.id); setPw(''); setEditId(null);}}>Reset password</Button>)}
                    {user.id !== row.id && row.role !== 'admin' && <Button size="sm" variant="ghost" onClick={()=>transferOwnership(row)}>Make owner</Button>}
                    {user.id !== row.id && <Button size="sm" variant="danger" onClick={()=>deleteUser(row)}>Delete</Button>}
                  </div>;
                  return String(value ?? "—");
                }} />
            )}
          </div>
          <p className="small" style={{marginTop:"var(--space-3)"}}>“Make owner” promotes the selected user to admin and changes your role to editor (keeps access, transfers primary control). Password resets invalidate existing sessions.</p>
        </CardBody></Card>
      )}
      {user.role === "admin" && (
      <Card><CardBody><CardHeader title="GitHub publishing (admin)" />
        <p style={{fontSize:13,color:"var(--color-text-secondary)",marginBottom:12}}>Stores token encrypted server-side (never shown back). Used only for explicit “Publish to GitHub”. Prefer <code>wrangler secret put GITHUB_TOKEN</code> when possible.</p>
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr auto",gap:"var(--space-3)",alignItems:"end",maxWidth:980}}>
          <div><label style={{display:"block",fontSize:12,marginBottom:4,color:"var(--color-text-secondary)"}}>Website</label>
            <select value={ghSite} onChange={e=>setGhSite(e.target.value)} style={{width:"100%",padding:"10px 12px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
              <option value="">Select website</option>
              {sites.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
          <div><label style={{display:"block",fontSize:12,marginBottom:4,color:"var(--color-text-secondary)"}}>GitHub token (repo contents write)</label>
            <input type="password" value={ghToken} onChange={e=>setGhToken(e.target.value)} placeholder="ghp_..." style={{width:"100%",padding:"10px 12px",border:"1px solid var(--color-border)",borderRadius:8}} /></div>
          <div style={{display:"flex",gap:8}}>
            <Button disabled={!ghSite || !ghToken} onClick={async ()=>{ setError(null); setUserMsg(null); try { await post('/api/integrations', { website_id: ghSite, provider:'github', status:'connected', token: ghToken }); setGhToken(''); setUserMsg('GitHub token saved (encrypted).'); await load(); } catch(e:any){ setError(e.message); } }}>Save token</Button>
            <Button variant="secondary" disabled={!ghSite} onClick={async ()=>{ setError(null); setUserMsg(null); try { const r:any = await post('/api/content-publish/github/check', { website_id: ghSite }); setUserMsg(r.ready ? ('GitHub ready: ' + r.repository + ' (' + r.branch + ')') : ('Not ready: ' + (r.message||r.reason||'unknown'))); } catch(e:any){ setError(e.message); } }}>Check readiness</Button>
          </div>
        </div>
      </CardBody></Card>
      )}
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
