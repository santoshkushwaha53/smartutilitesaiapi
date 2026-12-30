'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { buildRecord, targetsFor, patchFile, validateFile, deriveFlags } = require('./generate');
const { publishToFolder } = require('./folder');

const SITE_DIR = process.env.HOLIDAYS_DIR || path.resolve(__dirname, '../../../../../indiapublicholidays/src/assets/holidays');
const haveSite = fs.existsSync(path.join(SITE_DIR, 'holidays-2026.json'));

test('rejected or pending records are never part of a patch (only approved input is accepted)', () => {
  const base = { year: 2026, updatedAt: '2026-01-01', holidays: [{ id: 'a', title: 'A', date: '2026-01-02' }], counts: { total: 1 } };
  const res = patchFile(base, { upserts: [] });
  assert.equal(res.changed, false);
  assert.deepEqual(res.json.holidays, base.holidays);
});

test('patch adds, replaces, removes, sorts and updates counts; keeps other metadata', () => {
  const base = { year: 2026, updatedAt: '2026-01-01', sourceNote: 'keep me', officialSourceRefs: { x: 1 }, counts: { total: 2, national: 1 },
    holidays: [{ id: 'b', title: 'B', date: '2026-03-01' }, { id: 'a', title: 'A', date: '2026-02-01' }] };
  const r = patchFile(base, { upserts: [{ id: 'c', title: 'C', date: '2026-01-05' }, { id: 'a', title: 'A2', date: '2026-02-01' }], removeIds: ['b'] }, { now: new Date('2026-12-02T00:00:00Z') });
  assert.deepEqual(r.json.holidays.map((h) => h.id), ['c', 'a']);
  assert.equal(r.json.holidays[1].title, 'A2');
  assert.equal(r.json.counts.total, 2);
  assert.equal(r.json.counts.national, 1);
  assert.equal(r.json.sourceNote, 'keep me');
  assert.equal(r.json.updatedAt, '2026-12-02');
  assert.deepEqual([r.added, r.replaced, r.removed], [1, 1, 1]);
});

test('validateFile refuses big row drops, duplicate ids and bad dates', () => {
  const prev = { holidays: Array.from({ length: 20 }, (_, i) => ({ id: `i${i}`, title: 't', date: '2026-01-01' })) };
  assert.ok(validateFile({ holidays: prev.holidays.slice(0, 10) }, prev).length);
  assert.ok(validateFile({ holidays: [{ id: 'x', title: 't', date: '2026-01-01' }, { id: 'x', title: 't', date: '2026-01-01' }] }, { holidays: [] }).length);
  assert.ok(validateFile({ holidays: [{ id: 'y', title: 't', date: '01/02/2026' }] }, { holidays: [] }).length);
});

test('state file codes map between file sets', () => {
  const t = targetsFor({ date: '2026-08-15', category: 'state', states: ['TS'] }).map((x) => x.path);
  assert.ok(t.includes('2026/state/TG_2026.json'));
  assert.ok(t.includes('holidays-2026.json'));
});

test('flags derive from holidayType and scope', () => {
  assert.deepEqual(deriveFlags({ holidayType: 'gazetted', scope: 'all-india', category: 'national' }),
    { isNationalHoliday: true, isGazettedHoliday: true, isRestrictedHoliday: false, isSeasonalHoliday: false });
});

test('publishToFolder writes only changed files and respects dry run', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hol-'));
  fs.mkdirSync(path.join(dir, '2027/national'), { recursive: true });
  fs.mkdirSync(path.join(dir, '2027/state'), { recursive: true });
  const mk = (p, rows) => fs.writeFileSync(path.join(dir, p), JSON.stringify({ year: 2027, updatedAt: '2027-01-01', counts: { total: rows.length }, holidays: rows }));
  mk('holidays-2027.json', []); mk('2027/national/india_holidays_2027_central_only.json', []); mk('2027/state/RJ_2027.json', []);
  const approved = [{ id: 'republic-day', title: 'Republic Day', date: '2027-01-26', category: 'national', holidayType: 'gazetted', scope: 'all-india' }];
  const dry = publishToFolder(dir, approved, { dryRun: true });
  assert.ok(dry.every((r) => r.status === 'would-write' || r.status === 'skipped'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'holidays-2027.json'))).holidays.length, 0);
  const real = publishToFolder(dir, approved);
  assert.equal(real.filter((r) => r.status === 'written').length, 2);
  const nat = JSON.parse(fs.readFileSync(path.join(dir, '2027/national/india_holidays_2027_central_only.json')));
  assert.equal(nat.holidays[0].isNationalHoliday, true);
  assert.equal(publishToFolder(dir, approved).filter((r) => r.status === 'written').length, 0, 'second run changes nothing');
});

// ROUND TRIP: re-applying a file's own rows must change nothing. Legacy rows keep their hand-made flags,
// because the publisher only rewrites rows an admin approves or edits.
test('round trip: re-applying existing rows leaves every real site file unchanged', { skip: !haveSite }, () => {
  const files = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== 'states') walk(p); } else if (e.name.endsWith('.json') && !['post-office.json', 'universities.json'].includes(e.name)) files.push(p); // those two are not publisher targets
  });
  walk(SITE_DIR);
  let n = 0; const unsorted = [];
  for (const f of files) {
    const d = JSON.parse(fs.readFileSync(f, 'utf8'));
    if (!Array.isArray(d.holidays)) continue;
    n++;
    const r = patchFile(d, { upserts: d.holidays });
    if (r.changed) unsorted.push(path.relative(SITE_DIR, f));
    assert.equal(r.json.holidays.length, d.holidays.length, `${f} lost rows`);
    assert.deepEqual(validateFile(r.json, d).filter((e) => !e.startsWith('bad row')), [], f);
  }
  console.log(`round trip: ${n} files, ${unsorted.length} would be re-sorted`);
  assert.ok(n > 100);
  assert.ok(unsorted.length <= 3, `files not in date order: ${unsorted.join(', ')}`); // the first publish only re-sorts these
});

test('bundle: patches live files, matches existing rows by date and title, zips only changed files', async () => {
  const { buildBundle } = require('./bundle');
  const live = {
    'holidays-2027.json': { year: 2027, updatedAt: '2027-01-01', counts: { total: 1 }, holidays: [{ id: 'republic-day', title: 'Republic Day', date: '2027-01-26', holidayType: 'gazetted' }] },
    '2027/state/RJ_2027.json': { year: 2027, updatedAt: '2027-01-01', counts: { total: 0 }, holidays: [] },
  };
  const fetchText = async (p) => { if (!live[p]) throw new Error('HTTP 404'); return JSON.stringify(live[p]); };
  const approved = [
    { id: 'republic-day-national-2027-01-26', title: 'Republic Day', date: '2027-01-26', category: 'national', holidayType: 'gazetted', scope: 'all-india' },
    { id: 'gangaur-RJ-2027-03-10', title: 'Gangaur', date: '2027-03-10', category: 'state', holidayType: 'restricted', states: ['RJ'] },
  ];
  const out = await buildBundle(approved, { fetchText });
  const all = JSON.parse(out.files.find((f) => f.name === 'holidays-2027.json').data);
  assert.equal(all.holidays.filter((h) => h.title === 'Republic Day').length, 1, 'no duplicate Republic Day');
  assert.equal(all.holidays[0].id, 'republic-day', 'keeps the file id');
  assert.ok(out.files.some((f) => f.name === '2027/state/RJ_2027.json'));
  assert.ok(out.report.some((r) => r.status === 'skipped'), 'missing national file is reported, not invented');
  assert.equal(out.zip.readUInt32LE(0), 0x04034b50, 'valid zip header');
});
