-- Additive: "has this source changed since an admin last reviewed it?" Safe to re-run.
ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "fingerprint"          TEXT;
ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "reviewedFingerprint"  TEXT;
ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "reviewedAt"           TIMESTAMP(3);
ALTER TABLE "HolidaySource" ADD COLUMN IF NOT EXISTS "reviewedBy"           TEXT;
