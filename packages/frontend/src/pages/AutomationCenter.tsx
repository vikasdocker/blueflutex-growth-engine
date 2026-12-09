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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!user) { navigate("/login"); return; } load(); }, [user, navigate]);
  async function load() { try { const [j, r] = await Promise.all([get<{ items: any[] }>("/api/automation-jobs?pageSize=100"), get<{ items: any[] }>("/api/automation-runs?pageSize=50")]); setJobs(j.items ?? []); setRuns(r.items ?? []); } catch (e: any) { setError(e.message); } finally { setLoading(false); } }
  async function toggle(id: string, enabled: boolean) { try { await patch(`/api/automation-jobs/${id}`, { enabled }); load(); } catch (e: any) { setError(e.message); } }
  async function runNow(id: string) { try { const r:any = await post(`/api/automation-jobs/${id}/run`, {}); setError(null); alert('Job completed: ' + (r.type||'job')); load(); } catch (e: any) { setError(e.message); } }
  async function remove(id: string) { if (!confirm("Delete this job?")) return; try { await del(`/api/automation-jobs/${id}`); load(); } catch (e: any) { setError(e.message); } }
  if (!user) return null;
  if (loading) return <div style={{display:"flex",alignItems:"center",justifyContent:"center",minHeight:"40vh"}}><Spinner /></div>;
  return (<>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "var(--space-5)" }}>
        <div><h1>Automation Center</h1><p style={{ color: "var(--color-text-secondary)", marginTop: "var(--space-1)" }}>Scheduled jobs, execution history, retry management.</p></div>
      </div>
      {error && <Alert variant="error">{error}</Alert>}
      <Card><CardBody><CardHeader title="Scheduled jobs" /><div className="table-wrapper">
        {jobs.length === 0 ? (<EmptyState title="No automation jobs" description="Create scheduled jobs to run SEO tasks automatically." />) : (
          <DataTable columns={[
            { key: "type", label: "Type" }, { key: "cron", label: "Cron" }, { key: "status", label: "Status" }, { key: "enabled", label: "Enabled" }, { key: "actions", label: "Actions" },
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
            { key: "job_id", label: "Job" }, { key: "status", label: "Status" }, { key: "started_at", label: "Started" }, { key: "error_message", label: "Error" },
          ]} data={runs} renderCell={(value, col: string) => { if (col === "status") return <Badge variant={value === "completed" ? "success" : value === "failed" ? "error" : "neutral"}>{String(value)}</Badge>; if (col === "error_message") return String(value ?? "-"); return String(value); }} />
        )}
      </div></CardBody></Card>
    </>
  );
}
