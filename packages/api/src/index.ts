import { Hono } from "hono";
import { logger } from "hono/logger";
import { prettyJSON } from "hono/pretty-json";
import { secureHeaders } from "hono/secure-headers";
import { cors } from "hono/cors";
import { authMiddleware } from "./middleware/auth";
import { activityLogger } from "./middleware/activity";
import { rateLimit } from "./middleware/rateLimit";
import { healthRoutes } from "./routes/health";
import { authRoutes } from "./routes/auth";
import { websiteRoutes } from "./routes/websites";
import { integrationRoutes } from "./routes/integrations";
import { keywordRoutes } from "./routes/keywords";
import { clusterRoutes } from "./routes/clusters";
import { contentIdeaRoutes } from "./routes/content-ideas";
import { contentDocumentRoutes } from "./routes/content-documents";
import { contentGenerateRoutes } from "./routes/content-generate";
import { contentPublishRoutes } from "./routes/content-publish";
import { contentVersionRoutes } from "./routes/content-versions";
import { seoAuditRoutes } from "./routes/seo-audits";
import { seoIssueRoutes } from "./routes/seo-issues";
import { analyticsRoutes } from "./routes/analytics";
import { automationJobRoutes, runDueAutomationJobs } from "./routes/automation-jobs";
import { automationRunRoutes } from "./routes/automation-runs";
import { activityRoutes } from "./routes/activity";
import { userRoutes } from "./routes/users";
import { competitorRoutes } from "./routes/competitors";
import { internalLinkRoutes } from "./routes/internal-links";
import { contentBriefRoutes } from "./routes/content-brief";
import { indexingRoutes } from "./routes/indexing";
import { distributionRoutes } from "./routes/distribution";
import { overviewRoutes } from "./routes/overview";
import { insightsRoutes } from "./routes/insights";
import { rankRoutes } from "./routes/rank-tracking";
import { reportsRoutes } from "./routes/reports";
import { aiVisibilityRoutes } from "./routes/ai-visibility";
import { marketRoutes } from "./routes/market";
import { backlinksRoutes } from "./routes/backlinks";
import { domainResearchRoutes } from "./routes/domain-research";
import googleAuthRoutes from "./routes/google-auth";
import syncRoutes from "./routes/sync";
import { AppEnv } from "./types";

export const app = new Hono<AppEnv>();
app.use("*", logger());
app.use("*", prettyJSON());
app.use("*", secureHeaders());
app.use("*", async (c, next) => {
  const allowed = c.env.CORS_ORIGIN || c.env.APP_ORIGIN || "http://localhost:5173";
  return cors({ origin: allowed, credentials: true, allowHeaders: ["Content-Type","Authorization","X-CSRF-Token","X-Requested-With"], allowMethods: ["GET","POST","PUT","PATCH","DELETE","OPTIONS"] })(c, next);
});
// Baseline in-isolate rate limit; enforce with Cloudflare Rate Limiting/WAF in production.
app.use("/api/*", rateLimit({ windowMs: 60_000, max: 120, keyPrefix: "api" }));
app.use("/auth/*", rateLimit({ windowMs: 60_000, max: 30, keyPrefix: "auth" }));
// CSRF/origin guard for cookie-authenticated mutating requests.
app.use("*", async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (["POST","PUT","PATCH","DELETE"].includes(method)) {
    const origin = c.req.header("Origin");
    const allowed = c.env.CORS_ORIGIN || c.env.APP_ORIGIN || "http://localhost:5173";
    const hasSession = (c.req.header("Cookie") || "").includes("session=");
    if (hasSession && (!origin || origin !== allowed)) return c.json({ error: "Forbidden origin" }, 403);
  }
  await next();
});
app.use("*", activityLogger);
app.route("/health", healthRoutes);
app.route("/auth", authRoutes);
app.use("/api/*", authMiddleware);
app.route("/api/websites", websiteRoutes);
app.route("/api/integrations", integrationRoutes);
app.route("/api/keywords", keywordRoutes);
app.route("/api/clusters", clusterRoutes);
app.route("/api/content-ideas", contentIdeaRoutes);
app.route("/api/content-generate", contentGenerateRoutes);
app.route("/api/content-publish", contentPublishRoutes);
app.route("/api/content-documents", contentDocumentRoutes);
app.route("/api/content-versions", contentVersionRoutes);
app.route("/api/seo-audits", seoAuditRoutes);
app.route("/api/seo-issues", seoIssueRoutes);
app.route("/api/analytics", analyticsRoutes);
app.route("/api/automation-jobs", automationJobRoutes);
app.route("/api/automation-runs", automationRunRoutes);
app.route("/api/activity", activityRoutes);
app.route("/api/sync", syncRoutes);
app.route("/auth", googleAuthRoutes);
app.route("/api/users", userRoutes);
app.route("/api/competitors", competitorRoutes);
app.route("/api/internal-links", internalLinkRoutes);
app.route("/api/content-brief", contentBriefRoutes);
app.route("/api/indexing", indexingRoutes);
app.route("/api/distribution", distributionRoutes);
app.route("/api/overview", overviewRoutes);
app.route("/api/insights", insightsRoutes);
app.route("/api/rank", rankRoutes);
app.route("/api/reports", reportsRoutes);
app.route("/api/ai-visibility", aiVisibilityRoutes);
app.route("/api/market", marketRoutes);
app.route("/api/backlinks", backlinksRoutes);
app.route("/api/domain-research", domainResearchRoutes);
app.notFound(async (c) => {
  const path = new URL(c.req.url).pathname;
  if (path.startsWith("/api") || path.startsWith("/auth") || path.startsWith("/health")) {
    return c.json({ error: "not_found", message: "Route not found" }, 404);
  }
  // SPA fallback for client-side routes / direct refresh
  const url = new URL(c.req.url);
  url.pathname = "/";
  return c.env.ASSETS.fetch(new Request(url.toString(), c.req.raw));
});
app.onError((err, c) => { console.error("Unhandled error:", err); return c.json({ error: "internal_server_error", message: "An unexpected error occurred" }, 500); });
export default {
  fetch: app.fetch,
  async scheduled(event: ScheduledEvent, env: AppEnv["Bindings"], ctx: ExecutionContext) {
    ctx.waitUntil(runDueAutomationJobs(env, event.cron));
  },
};
