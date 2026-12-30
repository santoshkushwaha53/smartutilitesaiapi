'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createPublisher, indiaToday, indiaNow } = require('./publish-due');

test('the day changes at midnight India time', () => {
  assert.strictEqual(indiaToday(new Date('2026-12-31T18:29:00Z')), '2026-12-31');
  assert.strictEqual(indiaToday(new Date('2026-12-31T18:30:00Z')), '2027-01-01');
});

test('publishes due posts, at most once a minute, and survives errors', async () => {
  const calls = [];
  let fail = false;
  const publish = createPublisher({ blogPost: { updateMany: async (a) => { if (fail) throw new Error('down'); calls.push(a); return { count: 1 }; }, findMany: async () => [], update: async () => {} } }, { log: { error() {} } });
  const t = new Date('2027-01-03T06:00:00Z');
  assert.strictEqual(await publish(t), 1);
  assert.strictEqual(await publish(new Date(t.getTime() + 1000)), 0);
  assert.deepStrictEqual(calls[0].where.publishedAt, { lte: '2027-01-03T11:30' });
  assert.strictEqual(calls[0].where.status, 'scheduled');
  fail = true;
  assert.strictEqual(await publish(new Date(t.getTime() + 61000)), 0);
  fail = false;
  assert.strictEqual(await publish(new Date(t.getTime() + 62000)), 1);
});

test('a post with a time waits for that time, then keeps only the date', async () => {
  assert.strictEqual(indiaNow(new Date('2026-12-30T14:00:00Z')), '2026-12-30T19:30');
  assert.ok('2026-12-30T19:30' > indiaNow(new Date('2026-12-30T13:59:00Z')));
  assert.ok('2026-12-30' <= indiaNow(new Date('2026-12-29T18:30:00Z')));
  const updates = [];
  const publish = createPublisher({ blogPost: { updateMany: async () => ({ count: 1 }), findMany: async () => [{ id: 'a', publishedAt: '2026-12-30T19:30' }], update: async (a) => updates.push(a) } });
  await publish(new Date('2026-12-30T14:00:00Z'));
  assert.deepStrictEqual(updates, [{ where: { id: 'a' }, data: { publishedAt: '2026-12-30' } }]);
});
