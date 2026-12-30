'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { cleanContent } = require('./content');

const ok = { slug: 'mothers-day', lang: 'ta', status: 'published', data: { name: 'N', story: ['a'], extra: 1 } };

test('keeps only known fields', () => {
  const r = cleanContent(ok);
  assert.equal(r.error, undefined);
  assert.equal(r.data.extra, undefined);
});
test('refuses unknown language, empty publish and unsafe source link', () => {
  assert.ok(cleanContent({ ...ok, lang: 'xx' }).error);
  assert.ok(cleanContent({ ...ok, data: { name: 'N' } }).error);
  assert.ok(cleanContent({ ...ok, data: { ...ok.data, sourceUrl: 'javascript:alert(1)' } }).error);
  assert.equal(cleanContent({ ...ok, status: 'draft', data: {} }).error, undefined);
});
