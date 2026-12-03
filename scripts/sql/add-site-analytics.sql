-- First-party, cookieless page-view counters for the admin dashboard.
-- Additive and idempotent. Visitor hashes are per-day and pruned after 2 days.
CREATE TABLE IF NOT EXISTS "SiteDay" (
  "day"     TEXT NOT NULL PRIMARY KEY,
  "views"   INTEGER NOT NULL DEFAULT 0,
  "uniques" INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS "SitePathDay" (
  "day"   TEXT NOT NULL,
  "path"  TEXT NOT NULL,
  "views" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("day", "path")
);
CREATE TABLE IF NOT EXISTS "SiteVisitor" (
  "day"  TEXT NOT NULL,
  "hash" TEXT NOT NULL,
  PRIMARY KEY ("day", "hash")
);
