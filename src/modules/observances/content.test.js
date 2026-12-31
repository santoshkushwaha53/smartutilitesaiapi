'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { cleanContent, cleanPicture } = require('./content');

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

test('pictures: real image bytes or a https link only', () => {
  const jpg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]).toString('base64');
  assert.equal(cleanPicture({ slug: 'mothers-day', dataUrl: jpg }).mime, 'image/jpeg');
  assert.ok(cleanPicture({ slug: 'mothers-day', dataUrl: 'data:image/png;base64,' + Buffer.from('<svg onload=1>').toString('base64') }).error);
  assert.ok(cleanPicture({ slug: 'mothers-day', url: 'http://x.test/a.jpg' }).error);
  assert.equal(cleanPicture({ slug: 'mothers-day', url: 'https://x.test/a.jpg' }).url, 'https://x.test/a.jpg');
});

test('only our own R2 pictures can be removed from storage', () => {
  process.env.R2_PUBLIC_BASE = 'https://cdn.test/';
  const { keyOf } = require('./storage');
  assert.equal(keyOf('https://cdn.test/observances/mothers-day/a.webp'), 'observances/mothers-day/a.webp');
  assert.equal(keyOf('https://cdn.test/fashion/manifest.json'), null);
  assert.equal(keyOf('https://other.test/observances/x.jpg'), null);
  delete process.env.R2_PUBLIC_BASE;
});
