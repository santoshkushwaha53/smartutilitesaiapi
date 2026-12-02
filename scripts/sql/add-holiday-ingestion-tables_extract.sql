-- Additive migration for the admin "Extract" feature. Safe to re-run.
-- Run directly with psql/pg (this database is shared; do NOT use `prisma db push`).

ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "contentHash"        TEXT;
ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "contentChangedAt"   TIMESTAMP(3);
ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "remoteLastModified" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "HolidayExtract" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "targetKey"   TEXT NOT NULL,
  "year"        INTEGER NOT NULL,
  "sourceId"    TEXT,
  "docKind"     TEXT,
  "status"      TEXT NOT NULL DEFAULT 'ok',
  "message"     TEXT,
  "json"        TEXT,
  "valid"       BOOLEAN NOT NULL DEFAULT false,
  "errorCount"  INTEGER NOT NULL DEFAULT 0,
  "rowCount"    INTEGER NOT NULL DEFAULT 0,
  "contentHash" TEXT,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE ("targetKey", "year")
);
CREATE INDEX IF NOT EXISTS "HolidayExtract_year_idx" ON "HolidayExtract" ("year");
