'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { listTargets, sourceMatchesTarget } = require('./targets');
const { detectKind } = require('./kind');
const { validateExtract } = require('./validate');
const { extractToFile } = require('./extract');
const { extractTarget, buildCoverage, saveEdited } = require('./service');
const cases = require('./fixtures/validator-cases.json');

test('targets cover every static file family: 1 central + 1 bank + 5 boards + 36 states + 36 state boards', () => {
  const t = listTargets(2027);
  assert.equal(t.length, 79);
  assert.equal(new Set(t.map((x) => x.key)).size, 79);
  assert.ok(t.find((x) => x.key === 'state:TG' && x.path === '2027/state/TG_2027.json'));
  assert.ok(t.find((x) => x.key === 'state:DN'));
  assert.ok(t.find((x) => x.key === 'school-state:TS' && x.path === '2027/schools-holidays/state_boards/TS.json'));
  assert.ok(t.find((x) => x.key === 'school-state:DD'));
});

test('kind detection: pdf, image, rss, html', () => {
  assert.equal(detectKind({ url: 'https://x/a.pdf' }), 'pdf');
  assert.equal(detectKind({ url: 'https://x/pdfbind.ashx?id=1', head: Buffer.from('%PDF-1.7') }), 'pdf');
  assert.equal(detectKind({ url: 'https://x/a', contentType: 'image/jpeg' }), 'image');
  assert.equal(detectKind({ url: 'https://x/a', head: Buffer.from([0x89, 0x50, 0x4e, 0x47]) }), 'image');
  assert.equal(detectKind({ url: 'https://rbi.org.in/notifications_rss.xml' }), 'rss');
  assert.equal(detectKind({ url: 'https://x/holidays', contentType: 'text/html' }), 'html');
});

test('validator fixtures (shared with the Angular port)', () => {
  for (const c of cases) {
    const r = validateExtract(c.file, { year: c.year });
    assert.equal(r.valid, c.expectValid, c.name);
    const paths = r.errors.map((e) => e.path);
    for (const p of c.expectErrors) assert.ok(paths.includes(p), `${c.name}: expected error at ${p}, got ${paths}`);
  }
});

const html = `<h2>Tamil Nadu Public Holidays 2027</h2><table>
<tr><td>26 January 2027</td><td>Republic Day</td></tr>
<tr><td>10 March 2027</td><td>Ramzan (Idul Fitr)</td></tr></table>`;
const source = { id: 's1', name: 'TN test', url: 'https://tn.example/h', isOfficial: true, isActive: true, scope: 'state', stateCode: 'TN', kind: 'html' };

test('extraction builds a file that passes validation, per category', () => {
  const target = listTargets(2027).find((t) => t.key === 'state:TN');
  const { file, validation } = extractToFile({ raw: html, kind: 'html', source, target, year: 2027, now: new Date('2026-12-02T00:00:00Z') });
  assert.equal(file.holidays.length, 2);
  assert.equal(file.holidays[0].date, '2027-01-26');
  assert.deepEqual(file.holidays[0].states, ['TN']);
  assert.equal(validation.valid, true, JSON.stringify(validation.errors));
  const bank = listTargets(2027).find((t) => t.key === 'bank');
  const b = extractToFile({ raw: html, kind: 'html', source: { ...source, scope: 'bank' }, target: bank, year: 2027 });
  assert.equal(b.file.holidays[0].type, 'bank');
  assert.equal(b.validation.valid, true, JSON.stringify(b.validation.errors));
  const sch = listTargets(2027).find((t) => t.key === 'school-state:TS');
  const s = extractToFile({ raw: html, kind: 'html', source, target: sch, year: 2027 });
  assert.equal(s.file.holidays[0].holidayScope, 'board');
  assert.equal(s.validation.valid, true, JSON.stringify(s.validation.errors));
});

function fakePrisma(sources) {
  const ex = [];
  return {
    ex, upd: [],
    holidaySource: { findMany: async () => sources, update: async function ({ where, data }) { this.parent.upd.push({ where, data }); return {}; } },
    holidayExtract: {
      findUnique: async ({ where }) => ex.find((e) => e.targetKey === where.targetKey_year.targetKey && e.year === where.targetKey_year.year) || null,
      create: async ({ data }) => { ex.push(data); return data; },
      update: async ({ where, data }) => { Object.assign(ex.find((e) => e.id === where.id), data); return ex.find((e) => e.id === where.id); },
      findMany: async () => ex,
    },
  };
}

test('extractTarget: no source, fetch failure, image, html success', async () => {
  const target = listTargets(2027).find((t) => t.key === 'state:TN');
  const mk = (s) => { const p = fakePrisma(s); p.holidaySource.parent = p; return p; };

  let p = mk([]);
  assert.equal((await extractTarget({ prisma: p, target, sources: [], year: 2027, fetchDocument: async () => ({}) })).status, 'no-source');

  p = mk([source]);
  const failed = await extractTarget({ prisma: p, target, sources: [source], year: 2027, fetchDocument: async () => { throw new Error('HTTP 404'); } });
  assert.equal(failed.status, 'fetch-failed');
  assert.match(failed.message, /404/);
  assert.match(p.upd[0].data.lastError, /404/);

  p = mk([source]);
  const img = await extractTarget({ prisma: p, target, sources: [source], year: 2027, fetchDocument: async () => ({ kind: 'image', text: '', hash: 'h', remoteLastModified: null }) });
  assert.equal(img.status, 'unsupported-image');
  assert.equal(img.docKind, 'image');

  p = mk([source]);
  const ok = await extractTarget({ prisma: p, target, sources: [source], year: 2027, fetchDocument: async () => ({ kind: 'html', text: html, hash: 'h1', remoteLastModified: new Date('2026-10-06') }) });
  assert.equal(ok.status, 'ok'); assert.equal(ok.rowCount, 2); assert.equal(ok.valid, true); assert.equal(ok.docKind, 'html');
  assert.equal(p.upd[0].data.contentHash, 'h1');
  // second run with same content: contentChangedAt is not touched
  const again = await extractTarget({ prisma: p, target, sources: [{ ...source, contentHash: 'h1' }], year: 2027, fetchDocument: async () => ({ kind: 'html', text: html, hash: 'h1', remoteLastModified: null }) });
  assert.equal(again.id, ok.id);
  assert.equal('contentChangedAt' in p.upd[1].data, false);
});

test('saveEdited re-validates admin edits', async () => {
  const p = fakePrisma([]);
  const bad = await saveEdited({ prisma: p, key: 'state:TN', year: 2027, jsonText: '{oops' });
  assert.equal(bad.ok, false);
  const r = await saveEdited({ prisma: p, key: 'state:TN', year: 2027, jsonText: JSON.stringify({ year: 2027, updatedAt: '2026-12-02', holidays: [] }) });
  assert.equal(r.ok, true); assert.equal(r.validation.valid, true);
  assert.equal(p.ex[0].valid, true);
});

test('coverage lists all 79 targets and matches sources by category', async () => {
  const p = fakePrisma([source, { id: 's2', name: 'RBI', scope: 'bank', stateCode: null, url: 'u', kind: 'rss', isOfficial: true, isActive: true }]);
  p.holidaySource.findMany = async () => [source, { id: 's2', name: 'RBI', scope: 'bank', stateCode: null, url: 'u', kind: 'rss', isOfficial: true, isActive: true }];
  const cov = await buildCoverage({ prisma: p, year: 2027 });
  assert.equal(cov.length, 79);
  assert.equal(cov.find((t) => t.key === 'state:TN').source.id, 's1');
  assert.equal(cov.find((t) => t.key === 'bank').source.kind, 'rss');
  assert.equal(cov.find((t) => t.key === 'state:KL').source, null);
  assert.ok(sourceMatchesTarget({ scope: 'state', stateCode: 'TS' }, { category: 'state', code: 'TG' }));
});
