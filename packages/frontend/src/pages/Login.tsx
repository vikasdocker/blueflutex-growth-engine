import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Input, Alert, Card } from "../components/ui";
import { post } from "../lib/api";

export default function Login() {
  const navigate = useNavigate();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ email: "", password: "", name: "" });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "register") {
        await post("/auth/register", { email: form.email, password: form.password, name: form.name || undefined });
        await post("/auth/login", { email: form.email, password: form.password });
      } else {
        await post("/auth/login", { email: form.email, password: form.password });
      }
      window.location.replace("/");
    } catch (e: any) {
      setError(e.message || (mode === "register" ? "Registration failed" : "Login failed"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ height: "100vh", display: "flex", alignItems: "center", justifyContent: "center", background: "var(--color-bg-primary)" }}>
      <Card style={{ width: 400, padding: "var(--space-8)" }}>
        <div style={{ textAlign: "center", marginBottom: "var(--space-6)" }}>
          <div style={{ width: 40, height: 40, background: "linear-gradient(135deg, var(--color-primary), var(--color-info))", borderRadius: "var(--radius-md)", margin: "0 auto var(--space-3)", display: "flex", alignItems: "center", justifyContent: "center", color: "white", fontWeight: 700 }}>BF</div>
          <h2 style={{ fontSize: 24, fontWeight: 700, letterSpacing: "-0.02em" }}>Growth Engine</h2>
          <p style={{ color: "var(--color-text-secondary)", fontSize: 14, marginTop: "var(--space-1)" }}>
            {mode === "register" ? "Create the first admin account" : "Sign in to manage SEO"}
          </p>
        </div>
        {error && <Alert variant="error" style={{ marginBottom: "var(--space-4)" }}>{error}</Alert>}
        <form onSubmit={handleSubmit}>
          {mode === "register" && (
            <Input label="Name (optional)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          )}
          <Input label="Email or username" type="text" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          <Input label="Password" type="password" required helper={mode === "register" ? "At least 8 characters." : undefined} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
          <Button type="submit" style={{ width: "100%", marginTop: "var(--space-4)" }} disabled={loading}>
            {loading ? (mode === "register" ? "Creating account..." : "Signing in...") : (mode === "register" ? "Create account" : "Sign in")}
          </Button>
        </form>
        <p style={{ marginTop: "var(--space-4)", fontSize: 13, color: "var(--color-text-secondary)", textAlign: "center" }}>
          {mode === "register" ? (
            <>Already have an account? <button type="button" onClick={() => { setMode("login"); setError(null); }} style={{ background: "none", border: "none", color: "var(--color-primary)", cursor: "pointer", padding: 0 }}>Sign in</button></>
          ) : (
            <>First account becomes admin. <button type="button" onClick={() => { setMode("register"); setError(null); }} style={{ background: "none", border: "none", color: "var(--color-primary)", cursor: "pointer", padding: 0 }}>Create account</button></>
          )}
        </p>
      </Card>
    </div>
  );
}
