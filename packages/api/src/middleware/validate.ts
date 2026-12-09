import { ZodTypeAny } from "zod";
import { createMiddleware } from "hono/factory";
import { AppEnv } from "../types";
export function validate(schema: ZodTypeAny, source: "body"|"query"|"param" = "body") {
  return createMiddleware<AppEnv>(async (c, next) => {
    let data: unknown;
    if (source === "body") { try { data = await c.req.json(); } catch { return c.json({ error: "invalid_json", message: "Request body is not valid JSON" }, 400); } }
    else if (source === "query") { data = Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])); }
    else { data = c.req.param(); }
    const result = schema.safeParse(data);
    if (!result.success) return c.json({ error: "validation_error", message: "Request validation failed", issues: result.error.flatten().fieldErrors }, 400);
    (c as any).set("validated", result.data);
    await next();
  });
}
export const uuidParam = createMiddleware<AppEnv>(async (c, next) => {
  const id = c.req.param("id") ?? "";
  // Accept UUIDs and safe slug IDs (existing managed sites use ids like w_calcspace)
  if (!/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[A-Za-z0-9][A-Za-z0-9_-]{0,99})$/.test(id))
    return c.json({ error: "invalid_id", message: "Invalid ID format" }, 400);
  await next();
});
