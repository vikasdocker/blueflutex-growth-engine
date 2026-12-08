import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
const sql = readFileSync(join(__dirname, "../../../migrations/0001_initial_schema.sql"), "utf8");
describe("D1 migration v1", () => {
  it("contains all required tables", () => {
    for (const t of ["users","sessions","websites","integrations","keyword_clusters","keywords","content_ideas","content_documents","content_versions","seo_audits","analytics_snapshots","automation_jobs","automation_runs","activity_logs"])
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${t}`);
  });
  it("has FKs, uniques, check constraints, no plaintext password hint", () => {
    expect(sql).toMatch(/FOREIGN KEY/); expect(sql).toMatch(/UNIQUE/);
    expect(sql).toMatch(/CHECK \(role IN/); expect(sql).toMatch(/CHECK \(status IN/);
    expect(sql).not.toMatch(/password_hash TEXT NOT NULL DEFAULT/);
  });
});
