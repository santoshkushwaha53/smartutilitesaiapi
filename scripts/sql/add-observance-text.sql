-- Admin text for a special day, one row per day and language. Without a row the site's built-in text shows.
CREATE TABLE IF NOT EXISTS "ObservanceContent" (
  "slug"      TEXT NOT NULL,
  "lang"      TEXT NOT NULL,
  "status"    TEXT NOT NULL DEFAULT 'draft',
  "data"      JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("slug", "lang")
);
