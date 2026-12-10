CREATE TABLE IF NOT EXISTS backlink_gap_rows (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL,
  source TEXT NOT NULL,
  source_date TEXT,
  from_domain TEXT NOT NULL,
  to_domain TEXT NOT NULL,
  num_hosts INTEGER,
  links_to_target INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_backlink_gap_rows_website ON backlink_gap_rows(website_id);
CREATE INDEX IF NOT EXISTS idx_backlink_gap_rows_to ON backlink_gap_rows(website_id, to_domain);
