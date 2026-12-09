import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../components/Layout";
import { Card, CardBody, CardHeader, Button, Alert, EmptyState, Spinner, DataTable, Badge } from "../components/ui";
import { get, patch, post, del } from "../lib/api";
export default function AutomationCenter() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [jobs, setJobs] = useState<any[]>([]);
  const [runs, setRuns] = useState<any[]>([]);
  const [sites, setSites] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState({ website_id: "", type: "seo_audit", cron: "0 */6 * * *", enabled: true });
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const [j, r, w] = await Promise.all([get<{ items: any[] }>("/api/automation-jobs?pageSize=100"), get<{ items: any[] }>("/api/automation-runs?pageSize=50"), get<{items:any[]}>("/api/websites?pageSize=100")]); setJobs(j.items ?? []); setRuns(r.items ?? []); setSites(w.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  async function createJob(e: React.FormEvent) {
    e.preventDefault(); setError(null); setMsg(null);
    try {
      await post('/api/automation-jobs', { website_id: form.website_id || null, type: form.type, cron: form.cron, enabled: form.enabled });
      setMsg('Job created.'); await load();
    } catch (e:any) { setError(e.message); }
  }
  async function createPresets() {
    if (!form.website_id) { setError('Select a website first'); return; }
    setError(null); setMsg(null);
    try { const r:any = await post('/api/automation-jobs/presets/site', { website_id: form.website_id }); setMsg('Presets created: ' + (r.created||[]).join(', ') + (r.skipped?.length ? ' (skipped existing: ' + r.skipped.join(', ') + ')' : '')); await load(); }
    catch(e:any){ setError(e.message); }
  }
  async function createPresetsAll() {
    setError(null); setMsg(null);
    try { const r:any = await post('/api/automation-jobs/presets/all', {}); setMsg('Presets for all sites: created ' + r.created + ', skipped ' + r.skipped + '.'); await load(); }
    catch(e:any){ setError(e.message); }
  }
  async function runDueNow() {
    if (!confirm('Run due automation jobs now? This executes real jobs (sync/crawl) for enabled schedules.')) return;
    setError(null); setMsg(null);
    try { const r:any = await post('/api/automation-jobs/run-due', { cron: '0 */6 * * *' }); setMsg('Due run complete: checked ' + r.checked + ', ran ' + r.ran + '.'); await load(); }
    catch(e:any){ setError(e.message); }
  }
  async function retryRun(runId:string) {
    setError(null); setMsg(null);
    try { const r:any = await post('/api/automation-runs/' + runId + '/retry', {}); setMsg('Retry completed: ' + (r.type || 'job')); await load(); }
    catch(e:any){ setError(e.message); }
  }
  async function toggle(id: string, enabled: boolean) { try { await patch(`/api/automation-jobs/${id}`, { enabled }); load(); } catch (e: any) { setError(e.message); } }
  async function runNow(id: string) { try { const r:any = await post(`/api/automation-jobs/${id}/run`, {}); setError(null); alert('Job completed: ' + (r.type||'job')); load(); } catch (e: any) { setError(e.message); } }
  async function remove(id: string) { if (!confirm("Delete this job?")) return; try { await del(`/api/automation-jobs/${id}`); load(); } catch (e: any) { setError(e.message); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)", gap:"var(--space-3)", flexWrap:"wrap" }}>
        <div><h1>Automation Center</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Scheduled jobs, execution history, retry management. Supported real job types: <code>google_sync</code>, <code>seo_audit</code>, <code>keyword_discover</code>, <code>competitor_crawl</code>.</p></div>
        <Button variant="secondary" onClick={runDueNow}>Run due jobs now</Button>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      {msg && <Alert variant="success">{msg}</Alert>}
      <Card><CardBody><CardHeader title="Create job (admin)" />
        <form onSubmit={createJob} style={{display:"grid",gridTemplateColumns:"1fr 1fr 1fr auto auto",gap:"var(--space-3)",alignItems:"end",marginBottom:"var(--space-4)"}}>
          <div><label style={{display:"block",fontSize:12,marginBottom:4,color:"var(--color-text-secondary)"}}>Website (required for site jobs)</label>
            <select value={form.website_id} onChange={e=>setForm({...form,website_id:e.target.value})} style={{width:"100%",padding:"10px 12px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
              <option value="">All / none</option>
              {sites.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}
            </select></div>
          <div><label style={{display:"block",fontSize:12,marginBottom:4,color:"var(--color-text-secondary)"}}>Type</label>
            <select value={form.type} onChange={e=>setForm({...form,type:e.target.value})} style={{width:"100%",padding:"10px 12px",border:"1px solid var(--color-border)",borderRadius:8,background:"var(--color-surface)"}}>
              <option value="google_sync">google_sync</option>
              <option value="seo_audit">seo_audit</option>
              <option value="keyword_discover">keyword_discover</option>
              <option value="competitor_crawl">competitor_crawl</option>
            </select></div>
          <div><label style={{display:"block",fontSize:12,marginBottom:4,color:"var(--color-text-secondary)"}}>Cron</label>
            <input value={form.cron} onChange={e=>setForm({...form,cron:e.target.value})} style={{width:"100%",padding:"10px 12px",border:"1px solid var(--color-border)",borderRadius:8}} /></div>
          <label style={{display:"flex",gap:8,alignItems:"center",fontSize:13,paddingBottom:10}}><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/>Enabled</label>
          <Button type="submit">Create job</Button><Button type="button" variant="secondary" onClick={createPresets}>Create safe presets</Button><Button type="button" variant="secondary" onClick={createPresetsAll}>Presets for all sites</Button>
        </form>
        <div className="table-wrapper">
        {jobs.length === 0 ? (<EmptyState title="No automation jobs" description="Create scheduled jobs to run SEO tasks automatically." />) : (
          <DataTable columns={[
            { key: "type", label: "Type" }, { key: "website_id", label: "Website" }, { key: "cron", label: "Cron" }, { key: "status", label: "Status" }, { key: "last_run_at", label: "Last run" }, { key: "enabled", label: "Enabled" }, { key: "actions", label: "Actions" },
          ]} data={jobs} renderCell={(value, col: string, row: any) => {
            if (col === "status") return <Badge variant={value === "completed" ? "success" : value === "failed" ? "error" : "neutral"}>{String(value)}</Badge>;
            if (col === "enabled") return <Button variant="ghost" size="sm" onClick={() => toggle(row.id, !row.enabled)}>{row.enabled ? "On" : "Off"}</Button>;
            if (col === "actions") return (<div style={{ display: "flex", gap: "var(--space-2)" }}><Button variant="ghost" size="sm" onClick={() => runNow(row.id)}>Run now</Button><Button variant="danger" size="sm" onClick={() => remove(row.id)}>Delete</Button></div>);
            return String(value);
          }} />
        )}
      </div></CardBody></Card>
      <Card><CardBody><CardHeader title="Recent executions" /><div className="table-wrapper">
        {runs.length === 0 ? (<EmptyState title="No runs yet" description="Execution history appears here once jobs run." />) : (
          <DataTable columns={[
            { key: "job_id", label: "Job" }, { key: "status", label: "Status" }, { key: "started_at", label: "Started" }, { key: "finished_at", label: "Finished" }, { key: "error_message", label: "Error" }, { key: "actions", label: "Action" },
          ]} data={runs} renderCell={(value, col: string, row:any) => { if (col === "status") return <Badge variant={value === "completed" ? "success" : value === "failed" ? "error" : "neutral"}>{String(value)}</Badge>; if (col === "actions") return row.status === 'failed' ? <Button variant="ghost" size="sm" onClick={()=>retryRun(row.id)}>Retry</Button> : <span style={{fontSize:12,color:"var(--color-text-muted)"}}>-</span>; if (col === "error_message") return <span style={{fontSize:12}}>{String(value ?? "-")}</span>; return <span style={{fontSize:12}}>{String(value ?? "-")}</span>; }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
