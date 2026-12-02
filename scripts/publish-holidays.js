#!/usr/bin/env node
/**
 * Apply approved holidays from the database straight into a local checkout of the website.
 *
 *   npm run holidays:publish -- --dir ../indiapublicholidays/src/assets/holidays --year 2027 [--dry]
 *
 * Only files that change are written. Review with `git diff` in the website repo, then commit.
 */
require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const { publishToFolder } = require('../src/modules/holidays/publish/folder');
const { fromDbRow } = require('../src/modules/holidays/publish/bundle');

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i > -1 ? process.argv[i + 1] : undefined; };
(async () => {
  const dir = arg('dir'); const year = Number(arg('year')); const dryRun = process.argv.includes('--dry');
  if (!dir || !Number.isFinite(year)) { console.error('Usage: --dir <website>/src/assets/holidays --year <YYYY> [--dry]'); process.exit(1); }
  const prisma = new PrismaClient();
  const rows = await prisma.holiday.findMany({ where: { year } });
  const report = publishToFolder(dir, rows.map(fromDbRow), { dryRun });
  for (const r of report) console.log(r.status.padEnd(11), r.file, r.added != null ? `(+${r.added} ~${r.replaced} -${r.removed})` : (r.reason || (r.errors || []).join('; ')));
  console.log(`${rows.length} approved rows; ${report.filter((r) => /written|would/.test(r.status)).length} file(s) ${dryRun ? 'would change' : 'changed'}`);
  await prisma.$disconnect();
})();
