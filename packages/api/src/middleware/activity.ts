import { createMiddleware } from "hono/factory";
import { AppEnv } from "../types";
export const activityLogger = createMiddleware<AppEnv>(async (c, next) => {
  const start = Date.now();
  await next();
  try {
    const u = (c as any).get("user");
    await c.env.DB.prepare("INSERT INTO activity_logs (actor, action, target, metadata) VALUES (?, ?, ?, ?)")
      .bind(u?.id ?? null, c.req.method, c.req.path, JSON.stringify({ duration_ms: Date.now() - start, status: c.res.status })).run();
  } catch {}
});
