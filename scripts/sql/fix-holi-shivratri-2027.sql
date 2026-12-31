-- Holi 2027 is Tuesday 23 March: DoPT memorandum F. No. 12/2/2023-JCA of 16 July 2026, Annexure I
-- https://master-dopt.digifootprint.gov.in/static/uploads/2026/08/2ffd159748162a48c025f7e6ca5807d5.pdf
UPDATE "Holiday" SET "date" = '2027-03-23', "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = 'IN2027-011' AND "date" = '2027-03-22';

-- Maha Shivratri is in Annexure II (restricted), not among the 17 gazetted holidays.
UPDATE "Holiday" SET "holidayType" = 'restricted', "updatedAt" = CURRENT_TIMESTAMP WHERE "id" = 'IN2027-009' AND "holidayType" = 'gazetted';

-- State rows, only where the verified 2027 state lists put Holi on 23 March.
UPDATE "Holiday" SET "date" = '2027-03-23', "updatedAt" = CURRENT_TIMESTAMP WHERE "date" = '2027-03-22' AND "id" IN (
  'holi-AN-2027',
  'holi-AR-2027',
  'holi-BR-2027',
  'holi-CH-2027',
  'holi-DD-2027',
  'holi-DL-2027',
  'holi-GJ-2027',
  'holi-HP-2027',
  'holi-HR-2027',
  'holi-JH-2027',
  'holi-LD-2027',
  'holi-ML-2027',
  'holi-MP-2027',
  'holi-MZ-2027',
  'holi-NL-2027',
  'holi-PB-2027',
  'holi-RJ-2027',
  'holi-TR-2027');
