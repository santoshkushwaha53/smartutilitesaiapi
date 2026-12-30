-- Publish the new year article early: 31 December 2026, 6:30 AM India time (9:00 AM Malaysia).
UPDATE "BlogPost" SET "publishedAt" = $q$2026-12-31T06:30$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$post_newyear_plan$q$;
