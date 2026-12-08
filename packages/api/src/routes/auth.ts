import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
export const authRoutes = new Hono<AppEnv>();
const LoginSchema = z.object({ email: z.string().min(1), password: z.string().min(8) });
const RegisterSchema = z.object({ email: z.string().email(), password: z.string().min(8), name: z.string().min(1).max(120).optional(), role: z.enum(["admin","editor","viewer"]).optional() });
async function hashPassword(password: string, salt: string) {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(salt + password));
  return Array.from(new Uint8Array(hash)).map((b)=>b.toString(16).padStart(2,"0")).join("");
}
function makeToken() { const a = new Uint8Array(32); crypto.getRandomValues(a); return Array.from(a,(b)=>b.toString(16).padStart(2,"0")).join(""); }
async function getSessionUser(DB: D1Database, token: string) {
  const enc = new TextEncoder();
  const th = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(token)))).map((b)=>b.toString(16).padStart(2,"0")).join("");
  return DB.prepare("SELECT s.user_id, u.email, u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>datetime('now')").bind(th).first();
}
authRoutes.post("/register", async (c) => {
  const { DB } = c.env; let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = RegisterSchema.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { email, password, name, role } = p.data;
  const cnt = await DB.prepare("SELECT COUNT(*) as n FROM users").first();
  const isFirst = (cnt as any)?.n === 0;
  if (!isFirst) {
    const m = c.req.header("Cookie")?.match(/session=([^;]+)/);
    const s = m ? await getSessionUser(DB, m[1]) : null;
    if (!s || s.role !== "admin") return c.json({ error: "forbidden", message: "Only an admin can create users" }, 403);
  }
  if (await DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first())
    return c.json({ error:"conflict", message:"Email already registered" }, 409);
  const salt = crypto.randomUUID(); const ph = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  const assignedRole = isFirst ? "admin" : (role ?? "viewer");
  await DB.prepare("INSERT INTO users (id,email,name,role,password_hash) VALUES (?,?,?,?,?)").bind(id, email, name??null, assignedRole, ph+":"+salt).run();
  return c.json({ id, email, role: assignedRole }, 201);
});
authRoutes.post("/login", async (c) => {
  const { DB } = c.env; let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error:"invalid_json" }, 400); }
  const p = LoginSchema.safeParse(body); if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { email, password } = p.data;
  const identifier = email.includes("@") ? email : `${email}@blueflutex.in`;
  const user = await DB.prepare("SELECT * FROM users WHERE email=?").bind(identifier).first();
  if (!user) return c.json({ error:"unauthorized", message:"Invalid credentials" }, 401);
  const [hash, salt] = (user.password_hash as string).split(":");
  if (hash !== await hashPassword(password, salt)) return c.json({ error:"unauthorized", message:"Invalid credentials" }, 401);
  const token = makeToken(); const enc = new TextEncoder();
  const th = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(token)))).map((b)=>b.toString(16).padStart(2,"0")).join("");
  const sid = crypto.randomUUID(); const exp = new Date(Date.now()+604800000).toISOString();
  await DB.prepare("INSERT INTO sessions (id,user_id,token_hash,expires_at) VALUES (?,?,?,?)").bind(sid, user.id, th, exp).run();
  const isProd = c.req.url.startsWith("https://");
  c.header("Set-Cookie", `session=${token}; HttpOnly; Secure=${isProd?"true":"false"}; SameSite=Lax; Path=/; Max-Age=604800`);
  return c.json({ id: user.id, email: user.email, role: user.role, sessionId: sid });
});
authRoutes.post("/logout", async (c) => {
  const m = c.req.header("Cookie")?.match(/session=([^;]+)/);
  if (m) { const enc = new TextEncoder(); const th = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(m[1])))).map((b)=>b.toString(16).padStart(2,"0")).join(""); await c.env.DB.prepare("DELETE FROM sessions WHERE token_hash=?").bind(th).run(); }
  c.header("Set-Cookie", "session=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0");
  return c.json({ ok: true });
});
authRoutes.get("/me", async (c) => {
  const m = c.req.header("Cookie")?.match(/session=([^;]+)/);
  if (!m) return c.json({ error:"unauthorized", message:"No session" }, 401);
  const s = await getSessionUser(c.env.DB, m[1]);
  if (!s) return c.json({ error:"unauthorized", message:"Session expired" }, 401);
  return c.json({ user: { id: s.user_id, email: s.email, role: s.role } });
});
