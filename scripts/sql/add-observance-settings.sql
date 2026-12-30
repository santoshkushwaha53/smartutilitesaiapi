-- On/off switch for each special day on indiapublicholidays. A day without a row is on.
CREATE TABLE IF NOT EXISTS "ObservanceSetting" (
  "slug"      TEXT PRIMARY KEY,
  "enabled"   BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
