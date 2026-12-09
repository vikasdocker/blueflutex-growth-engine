-- Add real GSC query metrics to keywords (nullable; no fabricated defaults)
ALTER TABLE keywords ADD COLUMN impressions INTEGER;
ALTER TABLE keywords ADD COLUMN clicks INTEGER;
ALTER TABLE keywords ADD COLUMN ctr REAL;
ALTER TABLE keywords ADD COLUMN position REAL;
ALTER TABLE keywords ADD COLUMN opportunity_score INTEGER;
