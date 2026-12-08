PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE, name TEXT,
  role TEXT NOT NULL CHECK (role IN ('admin','editor','viewer')) DEFAULT 'viewer',
  password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL, token_hash TEXT NOT NULL, expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
CREATE TABLE IF NOT EXISTS websites (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL, domain TEXT NOT NULL UNIQUE,
  repository_url TEXT, repository_owner TEXT, repository_name TEXT, default_branch TEXT,
  sitemap_url TEXT, search_console_property TEXT,
  status TEXT NOT NULL CHECK (status IN ('active','disabled','pending')) DEFAULT 'active',
  publishing_method TEXT NOT NULL CHECK (publishing_method IN ('manual','github','api')) DEFAULT 'manual',
  seo_settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_websites_domain ON websites(domain);
CREATE INDEX IF NOT EXISTS idx_websites_status ON websites(status);
CREATE TABLE IF NOT EXISTS integrations (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('google_search_console','google_analytics','bing_webmaster','github')),
  status TEXT NOT NULL CHECK (status IN ('disconnected','connected','error')) DEFAULT 'disconnected',
  config_encrypted TEXT, last_sync_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  UNIQUE (website_id, provider)
);
CREATE INDEX IF NOT EXISTS idx_integrations_website ON integrations(website_id);
CREATE INDEX IF NOT EXISTS idx_integrations_provider ON integrations(provider);
CREATE TABLE IF NOT EXISTS keyword_clusters (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL, name TEXT NOT NULL,
  intent TEXT NOT NULL CHECK (intent IN ('informational','transactional','navigational','commercial')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_keyword_clusters_website ON keyword_clusters(website_id);
CREATE TABLE IF NOT EXISTS keywords (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL, cluster_id TEXT, term TEXT NOT NULL,
  intent TEXT NOT NULL CHECK (intent IN ('informational','transactional','navigational','commercial')),
  search_volume INTEGER, difficulty INTEGER CHECK (difficulty >= 0 AND difficulty <= 100),
  source TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','validated','in_progress','published','rejected')) DEFAULT 'new',
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  FOREIGN KEY (cluster_id) REFERENCES keyword_clusters(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_keywords_website ON keywords(website_id);
CREATE INDEX IF NOT EXISTS idx_keywords_cluster ON keywords(cluster_id);
CREATE INDEX IF NOT EXISTS idx_keywords_status ON keywords(status);
CREATE TABLE IF NOT EXISTS content_ideas (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL, cluster_id TEXT, keyword_id TEXT, title TEXT NOT NULL,
  description TEXT,
  intent TEXT NOT NULL CHECK (intent IN ('informational','transactional','navigational','commercial')),
  priority INTEGER NOT NULL CHECK (priority >= 1 AND priority <= 5) DEFAULT 3,
  status TEXT NOT NULL CHECK (status IN ('idea','draft','review','scheduled','published','archived')) DEFAULT 'idea',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  FOREIGN KEY (cluster_id) REFERENCES keyword_clusters(id) ON DELETE SET NULL,
  FOREIGN KEY (keyword_id) REFERENCES keywords(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_content_ideas_website ON content_ideas(website_id);
CREATE INDEX IF NOT EXISTS idx_content_ideas_status ON content_ideas(status);
CREATE TABLE IF NOT EXISTS content_documents (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL, cluster_id TEXT, title TEXT NOT NULL, seo_title TEXT,
  seo_description TEXT, slug TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('idea','draft','review','scheduled','published','archived')) DEFAULT 'draft',
  body_md TEXT, target_keywords TEXT NOT NULL DEFAULT '[]',
  quality_score INTEGER CHECK (quality_score >= 0 AND quality_score <= 100),
  quality_checks TEXT NOT NULL DEFAULT '{}', publish_url TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  published_at TEXT,
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  FOREIGN KEY (cluster_id) REFERENCES keyword_clusters(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_content_documents_website ON content_documents(website_id);
CREATE INDEX IF NOT EXISTS idx_content_documents_status ON content_documents(status);
CREATE INDEX IF NOT EXISTS idx_content_documents_slug ON content_documents(slug);
CREATE TABLE IF NOT EXISTS content_versions (
  id TEXT PRIMARY KEY,
  content_document_id TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL,
  body_md TEXT, change_note TEXT, created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (content_document_id) REFERENCES content_documents(id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  UNIQUE (content_document_id, version)
);
CREATE INDEX IF NOT EXISTS idx_content_versions_document ON content_versions(content_document_id);
CREATE TABLE IF NOT EXISTS seo_audits (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL, url TEXT NOT NULL, check_name TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('info','warning','error','critical')),
  detail TEXT, detected_at TEXT NOT NULL DEFAULT (datetime('now')), resolved_at TEXT,
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_seo_audits_website ON seo_audits(website_id);

CREATE TABLE IF NOT EXISTS seo_issues (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL REFERENCES websites(id) ON DELETE CASCADE,
  audit_id TEXT REFERENCES seo_audits(id) ON DELETE SET NULL,
  issue_type TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'info' CHECK (severity IN ('info','warning','error','critical')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','resolved','ignored')),
  url TEXT,
  title TEXT NOT NULL,
  description TEXT,
  recommendation TEXT,
  details_json TEXT NOT NULL DEFAULT '{}',
  detected_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_seo_issues_website ON seo_issues(website_id);
CREATE INDEX IF NOT EXISTS idx_seo_issues_audit ON seo_issues(audit_id);
CREATE INDEX IF NOT EXISTS idx_seo_issues_status ON seo_issues(status);
CREATE INDEX IF NOT EXISTS idx_seo_issues_severity ON seo_issues(severity);
CREATE INDEX IF NOT EXISTS idx_seo_audits_severity ON seo_audits(severity);
CREATE INDEX IF NOT EXISTS idx_seo_audits_resolved ON seo_audits(resolved_at);
CREATE TABLE IF NOT EXISTS analytics_snapshots (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL, date TEXT NOT NULL, source TEXT NOT NULL CHECK (source IN ('gsc','ga4','bing')),
  impressions INTEGER, clicks INTEGER, ctr REAL, position REAL, sessions INTEGER, indexed_pages INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  UNIQUE (website_id, date, source)
);
CREATE INDEX IF NOT EXISTS idx_analytics_snapshots_website ON analytics_snapshots(website_id);
CREATE INDEX IF NOT EXISTS idx_analytics_snapshots_date ON analytics_snapshots(date);
CREATE TABLE IF NOT EXISTS automation_jobs (
  id TEXT PRIMARY KEY,
  website_id TEXT, type TEXT NOT NULL, cron TEXT,
  status TEXT NOT NULL CHECK (status IN ('idle','scheduled','running','completed','failed','cancelled')) DEFAULT 'idle',
  enabled INTEGER NOT NULL DEFAULT 1, last_run_at TEXT, next_run_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_automation_jobs_website ON automation_jobs(website_id);
CREATE INDEX IF NOT EXISTS idx_automation_jobs_status ON automation_jobs(status);
CREATE INDEX IF NOT EXISTS idx_automation_jobs_enabled ON automation_jobs(enabled);
CREATE TABLE IF NOT EXISTS automation_runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL, status TEXT NOT NULL CHECK (status IN ('idle','scheduled','running','completed','failed','cancelled')),
  started_at TEXT NOT NULL DEFAULT (datetime('now')), finished_at TEXT,
  output_summary TEXT, error_message TEXT,
  FOREIGN KEY (job_id) REFERENCES automation_jobs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_automation_runs_job ON automation_runs(job_id);
CREATE INDEX IF NOT EXISTS idx_automation_runs_started ON automation_runs(started_at);
CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  actor TEXT, action TEXT NOT NULL, target TEXT, metadata TEXT,
  timestamp TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (actor) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_activity_logs_actor ON activity_logs(actor);
CREATE INDEX IF NOT EXISTS idx_activity_logs_timestamp ON activity_logs(timestamp);
