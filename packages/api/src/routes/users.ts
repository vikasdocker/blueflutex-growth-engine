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

async function hashPassword(password: string, salt: string) {
  const enc = new TextEncoder();
  const hash = await crypto.subtle.digest("SHA-256", enc.encode(salt + password));
  return Array.from(new Uint8Array(hash)).map((b) => b.toString(16).padStart(2, "0")).join("");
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
  await c.env.DB.prepare(
    "INSERT INTO users (id,email,name,role,password_hash) VALUES (?,?,?,?,?)"
  ).bind(id, email, name ?? null, role, `${ph}:${salt}`).run();
  return c.json({ id, email, name: name ?? null, role }, 201);
});
