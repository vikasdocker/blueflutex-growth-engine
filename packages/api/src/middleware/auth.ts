import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { AppEnv } from "../types";

export const authMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const cookie = c.req.header("Cookie");
  if (!cookie) return c.json({ error: "unauthorized", message: "No session cookie" }, 401);
  const match = cookie.match(/session=([^;]+)/);
  const token = match ? match[1] : null;
  if (!token) return c.json({ error: "unauthorized", message: "No session token" }, 401);
  const encoder = new TextEncoder();
  const tokenHash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
  const { DB } = c.env;
  const session = await DB.prepare(
    "SELECT s.user_id, u.email, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')"
  ).bind(tokenHash).first();
  if (!session) return c.json({ error: "unauthorized", message: "Session expired or invalid" }, 401);
  c.set("user", { id: session.user_id as string, email: session.email as string, role: session.role as string });
  await next();
});
export function requireRole(...roles: string[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get("user");
    if (!roles.includes(user.role)) return c.json({ error: "forbidden", message: "Insufficient role" }, 403);
    await next();
  });
}
