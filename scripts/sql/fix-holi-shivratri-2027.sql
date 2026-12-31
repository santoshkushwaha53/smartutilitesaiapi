-- Holi 2027 is Tuesday 23 March: DoPT memorandum F. No. 12/2/2023-JCA of 16 July 2026, Annexure I
-- https://master-dopt.digifootprint.gov.in/static/uploads/2026/08/2ffd159748162a48c025f7e6ca5807d5.pdf
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$IN2027-011$q$;

-- Maha Shivratri is in Annexure II (restricted), not among the 17 gazetted holidays.
UPDATE "Holiday" SET "holidayType" = $q$restricted$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$IN2027-009$q$;

-- State rows, only where the verified 2027 state lists put Holi on 23 March.
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-AN-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-AR-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-BR-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-CH-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-DD-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-DL-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-GJ-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-HP-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-HR-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-JH-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-LD-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-ML-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-MP-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-MZ-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-NL-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-PB-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-RJ-2027$q$;
UPDATE "Holiday" SET "date" = $q$2027-03-23$q$, "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = $q$holi-TR-2027$q$;
