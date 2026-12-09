CREATE TABLE IF NOT EXISTS competitors (
  id TEXT PRIMARY KEY,
  website_id TEXT NOT NULL,
  name TEXT NOT NULL,
  domain TEXT NOT NULL,
  sitemap_url TEXT,
  notes TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (website_id) REFERENCES websites(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_competitors_website ON competitors(website_id);
CREATE INDEX IF NOT EXISTS idx_competitors_domain ON competitors(domain);

CREATE TABLE IF NOT EXISTS competitor_pages (
  id TEXT PRIMARY KEY,
  competitor_id TEXT NOT NULL,
  url TEXT NOT NULL,
  status_code INTEGER,
  title TEXT,
  meta_description TEXT,
  h1 TEXT,
  word_count INTEGER,
  internal_links INTEGER,
  external_links INTEGER,
  fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
  raw_meta TEXT NOT NULL DEFAULT '{}',
  FOREIGN KEY (competitor_id) REFERENCES competitors(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_competitor_pages_competitor ON competitor_pages(competitor_id);
CREATE INDEX IF NOT EXISTS idx_competitor_pages_url ON competitor_pages(url);
