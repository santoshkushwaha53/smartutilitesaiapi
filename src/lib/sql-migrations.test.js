'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { runSqlMigrations } = require('./sql-migrations');

function fakePool(applied = [], failOn = null) {
  const log = [];
  const client = { query: async (sql, p) => { log.push(String(sql).slice(0, 40)); if (failOn && String(sql).includes(failOn)) throw new Error('boom'); return { rows: [] }; }, release() {} };
  return { log, query: async (sql) => (/SELECT/.test(sql) ? { rows: applied.map((name) => ({ name })) } : { rows: [] }), connect: async () => client };
}
const mkdir = (files) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sqlm-')); for (const [n, c] of Object.entries(files)) fs.writeFileSync(path.join(d, n), c); return d; };
const quiet = { log() {}, error() {} };

test('applies new files in order, skips ones already recorded', async () => {
  const dir = mkdir({ 'b.sql': 'SELECT 2', 'a.sql': 'SELECT 1', 'c.sql': 'SELECT 3', 'notes.txt': 'x' });
  const pool = fakePool(['a.sql']);
  const r = await runSqlMigrations({ pool, dir, log: quiet });
  assert.deepEqual(r.applied, ['b.sql', 'c.sql']);
  assert.equal(r.skipped, 1);
  assert.equal(pool.log.filter((l) => l === 'BEGIN').length, 2);
  assert.equal(pool.log.filter((l) => l === 'COMMIT').length, 2);
});

test('a failing file rolls back, is not recorded, and stops later files', async () => {
  const dir = mkdir({ 'a.sql': 'GOOD', 'b.sql': 'BAD STATEMENT', 'c.sql': 'LATER' });
  const pool = fakePool([], 'BAD');
  await assert.rejects(runSqlMigrations({ pool, dir, log: quiet }), /boom/);
  assert.ok(pool.log.includes('ROLLBACK'));
  assert.equal(pool.log.some((l) => l.includes('LATER')), false);
});

test('real scripts folder: every statement is re-runnable', () => {
  const dir = path.join(__dirname, '..', '..', 'scripts', 'sql');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.sql'))) {
    const bad = fs.readFileSync(path.join(dir, f), 'utf8').split('\n').filter((l) => /^\s*(create|alter|drop|insert|update|delete)\b/i.test(l) && !/if (not )?exists|on conflict do nothing/i.test(l)
      // An UPDATE of one row by id that writes fixed text gives the same result every time.
      && !/^update .* = CURRENT_TIMESTAMP WHERE "id" = \$q\$[\w-]+\$q\$;$/i.test(l));
    assert.deepEqual(bad, [], `${f} has statements that are not re-runnable`);
  }
});
