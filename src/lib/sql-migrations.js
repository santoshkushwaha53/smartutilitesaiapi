'use strict';
/**
 * Runs scripts/sql/*.sql once each, in filename order, and remembers what ran in "_sql_migrations".
 * Every file in that folder is written to be re-runnable (IF NOT EXISTS), so a second API
 * instance starting at the same moment, or a file re-applied by hand, is harmless.
 * Needed because this database is shared and `prisma migrate/db push` must not be used on it.
 * Turn off with AUTO_SQL_MIGRATIONS=off.
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_DIR = path.join(__dirname, '..', '..', 'scripts', 'sql');

async function runSqlMigrations({ pool, dir = DEFAULT_DIR, log = console } = {}) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  await pool.query('CREATE TABLE IF NOT EXISTS "_sql_migrations" ("name" TEXT PRIMARY KEY, "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)');
  const done = new Set((await pool.query('SELECT "name" FROM "_sql_migrations"')).rows.map((r) => r.name));
  const applied = [];
  for (const f of files) {
    if (done.has(f)) continue;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(fs.readFileSync(path.join(dir, f), 'utf8'));
      await client.query('INSERT INTO "_sql_migrations" ("name") VALUES ($1) ON CONFLICT DO NOTHING', [f]);
      await client.query('COMMIT');
      applied.push(f);
      log.log(`[sql-migrations] applied ${f}`);
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      log.error(`[sql-migrations] FAILED ${f}: ${e.message}`);
      throw e; // stop: later files may depend on this one
    } finally {
      client.release();
    }
  }
  return { applied, skipped: files.length - applied.length };
}

/** Production entry point: own short-lived pool from DATABASE_URL. Never throws, so a bad file cannot stop the API booting. */
async function runOnStartup() {
  if (process.env.AUTO_SQL_MIGRATIONS === 'off' || !process.env.DATABASE_URL) return null;
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 15000 });
  try { return await runSqlMigrations({ pool }); }
  catch (e) { console.error('[sql-migrations] stopped:', e.message); return null; }
  finally { await pool.end().catch(() => {}); }
}

module.exports = { runSqlMigrations, runOnStartup };
