-- Additive migration for email reminders. See add-holiday-ingestion-tables.sql
-- for why this project uses raw SQL instead of `prisma db push` (shared DB).

CREATE TABLE IF NOT EXISTS "ReminderSubscriber" (
  "id"          TEXT NOT NULL PRIMARY KEY,
  "email"       TEXT NOT NULL,
  "stateCode"   TEXT NOT NULL,
  "weekly"      BOOLEAN NOT NULL DEFAULT true,
  "longWeekend" BOOLEAN NOT NULL DEFAULT true,
  "confirmed"   BOOLEAN NOT NULL DEFAULT false,
  "token"       TEXT NOT NULL,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ReminderSubscriber_email_key" ON "ReminderSubscriber" ("email");
CREATE UNIQUE INDEX IF NOT EXISTS "ReminderSubscriber_token_key" ON "ReminderSubscriber" ("token");
CREATE INDEX IF NOT EXISTS "ReminderSubscriber_confirmed_idx" ON "ReminderSubscriber" ("confirmed");

CREATE TABLE IF NOT EXISTS "ReminderLog" (
  "id"           TEXT NOT NULL PRIMARY KEY,
  "subscriberId" TEXT NOT NULL REFERENCES "ReminderSubscriber"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "key"          TEXT NOT NULL,
  "sentAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "ReminderLog_subscriberId_key_key" ON "ReminderLog" ("subscriberId", "key");
