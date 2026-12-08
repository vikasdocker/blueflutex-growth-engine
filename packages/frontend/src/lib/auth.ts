export interface SessionUser { id: string; email: string; role: string; }
export async function getSession(): Promise<SessionUser | null> {
  try { const res = await fetch("/auth/me", { credentials: "include" }); if (!res.ok) return null; const data = await res.json(); return data.user ?? null; } catch { return null; }
}
export async function logout(): Promise<void> { await fetch("/auth/logout", { method: "POST", credentials: "include" }); }
