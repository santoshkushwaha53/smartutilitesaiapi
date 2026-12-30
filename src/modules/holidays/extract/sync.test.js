'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { listTargets } = require('./targets');
const { fingerprintOf, syncTarget, approveTarget } = require('./sync');

const target = listTargets(2027).find((t) => t.key === 'state:TN');
const page = (body, noise) => ({ kind: 'html', hash: noise, text: `<script>var t=${noise}</script><p>${body}</p>`, remoteLastModified: null });
const fakePrisma = (rows) => ({ holidaySource: { update: async ({ where, data }) => Object.assign(rows.find((r) => r.id === where.id), data) } });
const row = () => ({ id: 's1', name: 'TN', url: 'u', scope: 'state', stateCode: 'TN', isActive: true });

test('page noise does not count as a change, text does', () => {
  assert.equal(fingerprintOf(page('26 January', 1)), fingerprintOf(page('26 January', 2)));
  assert.notEqual(fingerprintOf(page('26 January', 1)), fingerprintOf(page('27 January', 1)));
});

test('first check is the baseline, a change is flagged until approved', async () => {
  const rows = [row()]; const prisma = fakePrisma(rows);
  const run = (body) => syncTarget({ prisma, fetchDocument: async () => page(body, 1), target, sources: rows });
  assert.equal((await run('a')).status, 'baseline');
  assert.equal((await run('a')).status, 'no-change');
  assert.equal((await run('b')).status, 'update-available');
  assert.equal((await run('b')).status, 'update-available');
  assert.equal((await approveTarget({ prisma, target, sources: rows, reviewer: 'x' })).approved, 1);
  assert.equal((await run('b')).status, 'no-change');
});

test('no source and fetch failure are reported', async () => {
  const rows = [row()]; const prisma = fakePrisma(rows);
  assert.equal((await syncTarget({ prisma, fetchDocument: async () => null, target, sources: [] })).status, 'no-source');
  assert.equal((await syncTarget({ prisma, fetchDocument: async () => { throw new Error('403'); }, target, sources: rows })).status, 'failed');
});
