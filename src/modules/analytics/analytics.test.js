'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanPath, dayOf } = require('./track');
const { upcomingFestivals, buildHealth } = require('./dashboard');

test('cleanPath keeps public pages and drops admin, api, junk and query strings', () => {
  assert.equal(cleanPath('/2027/bank-holidays?x=1#top'), '/2027/bank-holidays');
  assert.equal(cleanPath('/state/kerala/'), '/state/kerala');
  assert.equal(cleanPath('/'), '/');
  assert.equal(cleanPath('/admin/dashboard'), null);
  assert.equal(cleanPath('/api/x'), null);
  assert.equal(cleanPath('javascript:alert(1)'), null);
  assert.equal(cleanPath('/a b'), null);
  assert.equal(cleanPath('/' + 'x'.repeat(200)), null);
  assert.equal(cleanPath(42), null);
});

test('dayOf uses the India calendar day', () => {
  assert.equal(dayOf(new Date('2026-12-02T19:00:00Z')), '2026-12-03'); // 00:30 IST next day
  assert.equal(dayOf(new Date('2026-12-02T10:00:00Z')), '2026-12-02');
});

test('upcomingFestivals: window, year wrap, missing content', () => {
  const f = [
    { id: 'a', name: 'Christmas', month: 12, day: 25, seoTitle: 't', seoDescription: 'd', shortDesc: 's', heroImage: 'x.jpg', images: '[]', wishes: '["w"]' },
    { id: 'b', name: 'Pongal', month: 1, day: 14, seoTitle: '', seoDescription: null, shortDesc: null, description: null, images: '[]', wishes: '[]' },
    { id: 'c', name: 'Holi', month: 3, day: 14 },
    { id: 'd', name: 'Bad', month: 0, day: 0 },
  ];
  const r = upcomingFestivals(f, '2026-12-03', 60);
  assert.deepEqual(r.map((x) => x.id), ['a', 'b']);
  assert.equal(r[0].daysAway, 22); assert.equal(r[0].needsUpdate, false);
  assert.equal(r[1].date, '2027-01-14'); // wraps to next year
  assert.deepEqual(r[1].missing, ['SEO title', 'SEO description', 'description', 'image', 'wishes']);
});

test('buildHealth ranks issues and scores', () => {
  const clean = buildHealth({ trackingDays: 3 });
  assert.equal(clean.score, 100); assert.equal(clean.issues.length, 0);
  const h = buildHealth({ trackingDays: 0, extractFailed: 2, articlesNoSeo: 1, articlesNoImage: 4, visitsDropPct: 45, unconfirmedPct: 80, subscribers: 20 });
  assert.equal(h.issues[0].severity, 'high');
  assert.ok(h.issues.some((i) => i.area === 'Subscribers'));
  assert.equal(h.score, 100 - 12 - 12 - 5 - 2 - 2 - 2);
  assert.ok(h.issues.every((i, n, a) => !n || ['high', 'medium', 'low'].indexOf(a[n - 1].severity) <= ['high', 'medium', 'low'].indexOf(i.severity)));
  assert.equal(buildHealth({ trackingDays: 1, visitsDropPct: 39 }).issues.length, 0);
});
