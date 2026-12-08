import { z } from "zod";
export const WebsiteStatusSchema = z.enum(["active","disabled","pending"]);
export const PublishingMethodSchema = z.enum(["manual","github","api"]);
export const IntentSchema = z.enum(["informational","transactional","navigational","commercial"]);
export const OpportunityStatusSchema = z.enum(["new","validated","in_progress","published","rejected"]);
export const ContentStatusSchema = z.enum(["idea","draft","review","scheduled","published","archived"]);
export const JobStatusSchema = z.enum(["idle","scheduled","running","completed","failed","cancelled"]);
export const IntegrationStatusSchema = z.enum(["disconnected","connected","error"]);
export const AuditSeveritySchema = z.enum(["info","warning","error","critical"]);
export const WebsiteCreateSchema = z.object({
  name: z.string().min(1).max(120), domain: z.string().url().min(1).max(255),
  repository_url: z.string().url().or(z.literal("")).optional().nullable(),
  sitemap_url: z.string().url().or(z.literal("")).optional().nullable(),
  search_console_property: z.string().min(1).max(255).optional().nullable(),
  status: WebsiteStatusSchema.default("active"), publishing_method: PublishingMethodSchema.default("manual"),
  seo_settings: z.record(z.unknown()).default({}),
});
export const WebsiteUpdateSchema = WebsiteCreateSchema.partial();
export const KeywordCreateSchema = z.object({
  website_id: z.string().uuid(), cluster_id: z.string().uuid().optional().nullable(),
  term: z.string().min(1).max(255), intent: IntentSchema,
  search_volume: z.number().int().nonnegative().nullable().optional(),
  difficulty: z.number().int().min(0).max(100).nullable().optional(),
  source: z.string().min(1).max(100), status: OpportunityStatusSchema.default("new"),
});
export const ContentIdeaCreateSchema = z.object({
  website_id: z.string().uuid(), cluster_id: z.string().uuid().optional().nullable(),
  keyword_id: z.string().uuid().optional().nullable(), title: z.string().min(1).max(255),
  description: z.string().optional().nullable(), intent: IntentSchema,
  priority: z.number().int().min(1).max(5).default(3),
});
export const ContentDocumentCreateSchema = z.object({
  website_id: z.string().uuid(), cluster_id: z.string().uuid().optional().nullable(),
  title: z.string().min(1).max(255), seo_title: z.string().max(255).optional().nullable(),
  seo_description: z.string().max(320).optional().nullable(), slug: z.string().min(1).max(255),
  body_md: z.string().optional().nullable(), target_keywords: z.array(z.string()).default([]),
});
export const AutomationJobCreateSchema = z.object({
  website_id: z.string().uuid().optional().nullable(), type: z.string().min(1).max(100),
  cron: z.string().optional().nullable(), enabled: z.boolean().default(true),
});
export const PaginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type WebsiteCreateInput = z.infer<typeof WebsiteCreateSchema>;
export type WebsiteUpdateInput = z.infer<typeof WebsiteUpdateSchema>;
export type KeywordCreateInput = z.infer<typeof KeywordCreateSchema>;
export type ContentIdeaCreateInput = z.infer<typeof ContentIdeaCreateSchema>;
export type ContentDocumentCreateInput = z.infer<typeof ContentDocumentCreateSchema>;
export type AutomationJobCreateInput = z.infer<typeof AutomationJobCreateSchema>;
export type PaginationInput = z.infer<typeof PaginationSchema>;


export const SeoIssueUpsert = z.object({
  website_id: z.string().min(1),
  audit_id: z.string().min(1).optional().nullable(),
  issue_type: z.string().min(1).max(120),
  severity: z.enum(["info","warning","error","critical"]).default("info"),
  status: z.enum(["open","in_progress","resolved","ignored"]).default("open"),
  url: z.string().url().optional().nullable().or(z.literal("")),
  title: z.string().min(1).max(500),
  description: z.string().max(5000).optional().nullable(),
  recommendation: z.string().max(5000).optional().nullable(),
  details_json: z.string().optional().default("{}"),
});
export type SeoIssueUpsert = z.infer<typeof SeoIssueUpsert>;
