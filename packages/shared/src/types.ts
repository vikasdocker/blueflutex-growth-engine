export type WebsiteStatus = "active" | "disabled" | "pending";
export type PublishingMethod = "manual" | "github" | "api";
export type Intent = "informational" | "transactional" | "navigational" | "commercial";
export type OpportunityStatus = "new" | "validated" | "in_progress" | "published" | "rejected";
export type ContentStatus = "idea" | "draft" | "review" | "scheduled" | "published" | "archived";
export type JobStatus = "idle" | "scheduled" | "running" | "completed" | "failed" | "cancelled";
export type IntegrationStatus = "disconnected" | "connected" | "error";
export type AuditSeverity = "info" | "warning" | "error" | "critical";

export interface Website {
  id: string; name: string; domain: string; repository_url: string | null;
  repository_owner: string | null; repository_name: string | null; default_branch: string | null;
  sitemap_url: string | null; search_console_property: string | null; status: WebsiteStatus;
  publishing_method: PublishingMethod; seo_settings: Record<string, unknown>;
  created_at: string; updated_at: string;
}
export interface Integration {
  id: string; website_id: string; provider: "google_search_console"|"google_analytics"|"bing_webmaster"|"github";
  status: IntegrationStatus; config_encrypted: string | null; last_sync_at: string | null;
  created_at: string; updated_at: string;
}
export interface KeywordCluster { id: string; website_id: string; name: string; intent: Intent; created_at: string; }
export interface Keyword {
  id: string; website_id: string; cluster_id: string | null; term: string; intent: Intent;
  search_volume: number | null; difficulty: number | null; source: string; status: OpportunityStatus;
  created_at: string; updated_at: string;
}
export interface ContentDocument {
  id: string; website_id: string; cluster_id: string | null; title: string; seo_title: string | null;
  seo_description: string | null; slug: string; status: ContentStatus; body_md: string | null;
  target_keywords: string[]; quality_score: number | null; quality_checks: Record<string, unknown>;
  publish_url: string | null; created_at: string; updated_at: string; published_at: string | null;
}
export interface ContentVersion {
  id: string; content_document_id: string; version: number; title: string; body_md: string | null;
  change_note: string | null; created_by: string | null; created_at: string;
}
export interface ContentIdea {
  id: string; website_id: string; cluster_id: string | null; keyword_id: string | null;
  title: string; description: string | null; intent: Intent; priority: number; status: ContentStatus; created_at: string;
}
export interface SeoAudit {
  id: string; website_id: string; url: string; check: string; severity: AuditSeverity;
  detail: string | null; detected_at: string; resolved_at: string | null;
}
export interface AnalyticsSnapshot {
  id: string; website_id: string; date: string; source: "gsc"|"ga4"|"bing"; impressions: number | null;
  clicks: number | null; ctr: number | null; position: number | null; sessions: number | null;
  indexed_pages: number | null; created_at: string;
}
export interface AutomationJob {
  id: string; website_id: string | null; type: string; cron: string | null; status: JobStatus;
  enabled: boolean; last_run_at: string | null; next_run_at: string | null; created_at: string; updated_at: string;
}
export interface AutomationRun {
  id: string; job_id: string; status: JobStatus; started_at: string; finished_at: string | null;
  output_summary: string | null; error_message: string | null;
}
export interface ActivityLog {
  id: string; actor: string | null; action: string; target: string | null;
  metadata: Record<string, unknown> | null; timestamp: string;
}
export interface User { id: string; email: string; name: string | null; role: "admin"|"editor"|"viewer"; password_hash: string; created_at: string; }
export interface Session { id: string; user_id: string; token_hash: string; expires_at: string; created_at: string; }
export interface Paginated<T> { items: T[]; total: number; page: number; pageSize: number; }
export interface HealthResponse { status: "ok"; database: "ok" | "error"; timestamp: string; }


export type SeoIssueSeverity = "info" | "warning" | "error" | "critical";
export type SeoIssueStatus = "open" | "in_progress" | "resolved" | "ignored";
export interface SeoIssue {
  id: string;
  website_id: string;
  audit_id: string | null;
  issue_type: string;
  severity: SeoIssueSeverity;
  status: SeoIssueStatus;
  url: string | null;
  title: string;
  description: string | null;
  recommendation: string | null;
  details_json: string;
  detected_at: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}
