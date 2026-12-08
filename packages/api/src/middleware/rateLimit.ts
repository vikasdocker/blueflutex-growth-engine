import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../types";

/**
 * Best-effort in-isolate rate limiter. Not a substitute for Cloudflare Rate Limiting rules/WAF
 * in production (isolates are ephemeral). Provides baseline protection in dev/single-isolate.
 */
type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

export function rateLimit(opts: { windowMs: number; max: number; keyPrefix?: string }): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const ip = c.req.header("cf-connecting-ip") || c.req.header("x-forwarded-for") || "unknown";
    const key = `${opts.keyPrefix ?? "rl"}:${ip}`;
    const now = Date.now();
    const b = buckets.get(key);
    if (!b || now > b.resetAt) {
      buckets.set(key, { count: 1, resetAt: now + opts.windowMs });
    } else {
      b.count += 1;
      if (b.count > opts.max) {
        const retry = Math.max(1, Math.ceil((b.resetAt - now) / 1000));
        c.header("Retry-After", String(retry));
        return c.json({ error: "Too many requests. Please try again later." }, 429);
      }
    }
    // opportunistic cleanup
    if (buckets.size > 5000) {
      for (const [k, v] of buckets) if (now > v.resetAt) buckets.delete(k);
    }
    await next();
  };
}
