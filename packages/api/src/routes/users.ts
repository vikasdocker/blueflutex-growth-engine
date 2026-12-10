import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
import { authMiddleware, requireRole } from "../middleware/auth";

export const userRoutes = new Hono<AppEnv>();
userRoutes.use("*", authMiddleware, requireRole("admin"));

const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(1).max(120).optional(),
  role: z.enum(["admin", "editor", "viewer"]).default("viewer"),
});
const PatchUserSchema = z.object({
  email: z.string().email().optional(),
  name: z.string().min(1).max(120).optional().nullable(),
  role: z.enum(["admin", "editor", "viewer"]).optional(),
});
const ResetPasswordSchema = z.object({ password: z.string().min(8) });
const TransferSchema = z.object({ confirm: z.literal(true) });

async function hashPassword(password: string, salt: string) {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(salt + password));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function countAdmins(DB: D1Database) {
  const r = await DB.prepare("SELECT COUNT(*) as n FROM users WHERE role='admin'").first<any>();
  return Number(r?.n || 0);
}

userRoutes.get("/", async (c) => {
  const { results } = await c.env.DB.prepare(
    "SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC"
  ).all();
  return c.json({ items: results ?? [] });
});

userRoutes.post("/", async (c) => {
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const p = CreateUserSchema.safeParse(body);
  if (!p.success) return c.json({ error: "validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { email, password, name, role } = p.data;
  const exists = await c.env.DB.prepare("SELECT id FROM users WHERE email=?").bind(email).first();
  if (exists) return c.json({ error: "conflict", message: "Email already registered" }, 409);
  const salt = crypto.randomUUID();
  const ph = await hashPassword(password, salt);
  const id = crypto.randomUUID();
  await c.env.DB.prepare("INSERT INTO users (id,email,name,role,password_hash) VALUES (?,?,?,?,?)").bind(id, email, name ?? null, role, `${ph}:${salt}`).run();
  return c.json({ id, email, name: name ?? null, role }, 201);
});

userRoutes.patch("/:id", async (c) => {
  const id = c.req.param("id");
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const p = PatchUserSchema.safeParse(body);
  if (!p.success) return c.json({ error: "validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env;
  const target = await DB.prepare("SELECT id,email,name,role FROM users WHERE id=?").bind(id).first<any>();
  if (!target) return c.json({ error: "not_found", message: "User not found" }, 404);
  const actor = c.get("user");
  const updates = p.data;

  if (updates.email && updates.email !== target.email) {
    const exists = await DB.prepare("SELECT id FROM users WHERE email=? AND id!=?").bind(updates.email, id).first();
    if (exists) return c.json({ error: "conflict", message: "Email already registered" }, 409);
  }
  if (updates.role && target.role === "admin" && updates.role !== "admin") {
    const admins = await countAdmins(DB);
    if (admins <= 1) return c.json({ error: "last_admin", message: "Cannot demote the last admin" }, 400);
  }
  if (actor.id === id && updates.role && updates.role !== "admin") {
    const admins = await countAdmins(DB);
    if (admins <= 1) return c.json({ error: "last_admin", message: "Cannot demote your own admin account when you are the last admin" }, 400);
  }

  const nextEmail = updates.email ?? target.email;
  const nextName = updates.name === undefined ? target.name : updates.name;
  const nextRole = updates.role ?? target.role;
  await DB.prepare("UPDATE users SET email=?, name=?, role=? WHERE id=?").bind(nextEmail, nextName, nextRole, id).run();
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))")
    .bind(crypto.randomUUID(), actor.id, "user.update", "user:" + id, JSON.stringify({ email: nextEmail, role: nextRole })).run();
  return c.json({ id, email: nextEmail, name: nextName, role: nextRole });
});

userRoutes.post("/:id/reset-password", async (c) => {
  const id = c.req.param("id");
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const p = ResetPasswordSchema.safeParse(body);
  if (!p.success) return c.json({ error: "validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { DB } = c.env;
  const target = await DB.prepare("SELECT id,email FROM users WHERE id=?").bind(id).first<any>();
  if (!target) return c.json({ error: "not_found", message: "User not found" }, 404);
  const salt = crypto.randomUUID();
  const ph = await hashPassword(p.data.password, salt);
  await DB.prepare("UPDATE users SET password_hash=? WHERE id=?").bind(`${ph}:${salt}`, id).run();
  await DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id).run();
  const actor = c.get("user");
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))")
    .bind(crypto.randomUUID(), actor.id, "user.reset_password", "user:" + id, JSON.stringify({ email: target.email })).run();
  return c.json({ ok: true, message: "Password reset. User sessions invalidated." });
});

userRoutes.post("/:id/transfer-ownership", async (c) => {
  const id = c.req.param("id");
  let body: unknown;
  try { body = await c.req.json(); } catch { return c.json({ error: "invalid_json" }, 400); }
  const p = TransferSchema.safeParse(body);
  if (!p.success) return c.json({ error: "validation_error", message: "confirm=true required" }, 400);
  const { DB } = c.env;
  const actor = c.get("user");
  if (actor.id === id) return c.json({ error: "invalid_target", message: "Cannot transfer ownership to yourself" }, 400);
  const target = await DB.prepare("SELECT id,email,role FROM users WHERE id=?").bind(id).first<any>();
  if (!target) return c.json({ error: "not_found", message: "User not found" }, 404);
  // Transfer primary ownership: target becomes admin, current actor becomes editor (retains access but no longer primary admin owner).
  await DB.prepare("UPDATE users SET role='admin' WHERE id=?").bind(id).run();
  await DB.prepare("UPDATE users SET role='editor' WHERE id=?").bind(actor.id).run();
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))")
    .bind(crypto.randomUUID(), actor.id, "user.transfer_ownership", "user:" + id, JSON.stringify({ from: actor.id, to: id, toEmail: target.email })).run();
  return c.json({ ok: true, message: `Ownership transferred to ${target.email}. Your role is now editor.` });
});

userRoutes.delete("/:id", async (c) => {
  const id = c.req.param("id");
  const { DB } = c.env;
  const actor = c.get("user");
  if (actor.id === id) return c.json({ error: "invalid_target", message: "Cannot delete your own account" }, 400);
  const target = await DB.prepare("SELECT id,email,role FROM users WHERE id=?").bind(id).first<any>();
  if (!target) return c.json({ error: "not_found", message: "User not found" }, 404);
  if (target.role === "admin") {
    const admins = await countAdmins(DB);
    if (admins <= 1) return c.json({ error: "last_admin", message: "Cannot delete the last admin" }, 400);
  }
  await DB.prepare("DELETE FROM sessions WHERE user_id=?").bind(id).run();
  await DB.prepare("DELETE FROM users WHERE id=?").bind(id).run();
  await DB.prepare("INSERT INTO activity_logs (id, actor, action, target, metadata, timestamp) VALUES (?,?,?,?,?,datetime('now'))")
    .bind(crypto.randomUUID(), actor.id, "user.delete", "user:" + id, JSON.stringify({ email: target.email, role: target.role })).run();
  return c.json({ ok: true });
});
