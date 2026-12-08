import { Hono } from "hono";
import { z } from "zod";
import { AppEnv } from "../types";
export const activityRoutes = new Hono<AppEnv>();
const Pagination = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) });
activityRoutes.get("/", async (c) => {
  const { DB } = c.env; const p = Pagination.safeParse(Object.fromEntries(Object.entries(c.req.queries()).map(([k, v]) => [k, v[v.length - 1]])));
  if (!p.success) return c.json({ error:"validation_error", issues: p.error.flatten().fieldErrors }, 400);
  const { page, pageSize } = p.data; const off = (page-1)*pageSize;
  const [items, count] = await Promise.all([DB.prepare("SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT ? OFFSET ?").bind(pageSize, off).all(), DB.prepare("SELECT COUNT(*) as n FROM activity_logs").first()]);
  return c.json({ items: items.results, total: (count as any)?.n ?? 0, page, pageSize });
});
