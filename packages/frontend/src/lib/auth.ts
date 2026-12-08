export interface SessionUser { id: string; email: string; role: string; }
export async function getSession(): Promise<SessionUser | null> {
  try {
    const res = await fetch("/auth/me", { credentials: "include" });
    if (!res.ok) return null;
    const data = await res.json() as any;
    // supports both {user:{...}} and flat shapes
    const u = data?.user ?? data;
    if (u && u.id && u.email) return { id: String(u.id), email: String(u.email), role: String(u.role ?? "viewer") };
    return null;
  } catch { return null; }
}
export async function logout(): Promise<void> { await fetch("/auth/logout", { method: "POST", credentials: "include" }); }
