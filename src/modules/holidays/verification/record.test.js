'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanRecord } = require('./record');

const base = { year: 2027, key: 'school-state:KA', status: 'published', sourceUrl: 'https://example.com/a' };

test('accepts a complete record and stamps the check date', () => {
  const r = cleanRecord(base, '2026-12-30');
  assert.equal(r.error, undefined);
  assert.equal(r.data.checkedOn, '2026-12-30');
});

test('rejects bad keys, statuses, links and a verified list without a source', () => {
  for (const bad of [{ key: 'x' }, { status: 'done' }, { sourceUrl: 'javascript:alert(1)' }, { status: 'verified', sourceUrl: '' }, { publishedOn: '30/12/2026' }]) {
    assert.ok(cleanRecord({ ...base, ...bad }).error, JSON.stringify(bad));
  }
});

test('pending needs no source and has no check date', () => {
  assert.equal(cleanRecord({ year: 2026, key: 'bank', status: 'pending' }).data.checkedOn, '');
});
