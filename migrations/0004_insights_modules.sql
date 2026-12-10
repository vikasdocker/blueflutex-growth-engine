-- Real-data modules: rank tracking snapshots (GSC-based), AI visibility checks, report cache metadata
CREATE TABLE IF NOT EXISTS rank_targets (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL,
  keyword_id TEXT,
  term TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT 'ALL',
  device TEXT NOT NULL DEFAULT 'ALL',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  FOREIGN KEY (keyword_id) REFERENCES keywords(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_rank_targets_website ON rank_targets(website_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_rank_targets_unique ON rank_targets(website_id, lower(term), country, device);

CREATE TABLE IF NOT EXISTS rank_snapshots (
  id TEXT PRIMARY KEY,
  rank_target_id TEXT NOT NULL,
  website_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'gsc',
  date TEXT NOT NULL,
  position REAL,
  clicks INTEGER,
  impressions INTEGER,
  ctr REAL,
  page_url TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (rank_target_id) REFERENCES rank_targets(id) ON DELETE CASCADE,
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE,
  UNIQUE (rank_target_id, date, source)
);
CREATE INDEX IF NOT EXISTS idx_rank_snapshots_target ON rank_snapshots(rank_target_id);
CREATE INDEX IF NOT EXISTS idx_rank_snapshots_website_date ON rank_snapshots(website_id, date);

CREATE TABLE IF NOT EXISTS ai_visibility_runs (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT,
  prompt TEXT NOT NULL,
  response_text TEXT,
  cited INTEGER NOT NULL DEFAULT 0,
  cited_url TEXT,
  sentiment TEXT,
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_ai_visibility_runs_website ON ai_visibility_runs(website_id);

CREATE TABLE IF NOT EXISTS external_data_sources (
  id TEXT PRIMARY KEY,
  website_id TEXT,
  kind TEXT NOT NULL,
  provider TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'not_connected',
  config_json TEXT NOT NULL DEFAULT '{}',
  last_import_at TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_external_data_sources_kind ON external_data_sources(kind);
