import { Hono } from "hono";
import { AppEnv } from "../types";
export const healthRoutes = new Hono<AppEnv>();
healthRoutes.get("/", async (c) => {
  const { DB } = c.env; let database = "error";
  try { await DB.prepare("SELECT 1").first(); database = "ok"; } catch {}
  return c.json({ status: database === "ok" ? "ok" : "degraded", database, timestamp: new Date().toISOString() });
});
