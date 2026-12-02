'use strict';
const { buildRecord, targetsFor, patchFile, validateFile, serialize } = require('./generate');
const { makeZip } = require('./zip');

/** Database Holiday row (approved set) -> approved-record shape the generator takes. */
function fromDbRow(r) {
  let states = [];
  try { states = typeof r.states === 'string' ? JSON.parse(r.states) : (r.states || []); } catch { states = []; }
  return {
    id: r.id, title: r.title, date: r.date, year: r.year, category: r.type,
    holidayType: r.holidayType, states, description: r.description || '',
    sourceUrl: r.sourceUrl, sourceName: r.sourceName, provisional: !!r.provisional,
  };
}

/**
 * Build the static-folder update for a set of approved holidays.
 * Base files come from the live static site (the website is static, so its JSON is public), patched,
 * and only files that actually change go into the ZIP, in the same folder layout as src/assets/holidays.
 * `fetchText(relPath)` is injected so tests need no network.
 */
async function buildBundle(approved, { fetchText, removeIds = [], now = new Date() } = {}) {
  const plan = new Map();
  const add = (p, k, v) => { if (!plan.has(p)) plan.set(p, { upserts: [], removeIds: [] }); plan.get(p)[k].push(v); };
  for (const a of approved) { const rec = buildRecord(a); for (const t of targetsFor(a)) add(t.path, 'upserts', rec); }
  for (const r of removeIds) for (const t of targetsFor(r.target)) add(t.path, 'removeIds', r.id);

  const files = [], report = [];
  for (const [rel, ops] of plan) {
    let prev;
    try { prev = JSON.parse(await fetchText(rel)); } catch (e) { report.push({ file: rel, status: 'skipped', reason: `cannot load current file (${e.message})` }); continue; }
    const res = patchFile(prev, ops, { now });
    const errors = validateFile(res.json, prev);
    if (errors.length) { report.push({ file: rel, status: 'refused', errors }); continue; }
    if (!res.changed) { report.push({ file: rel, status: 'unchanged' }); continue; }
    files.push({ name: rel, data: serialize(res.json) });
    report.push({ file: rel, status: 'changed', added: res.added, replaced: res.replaced, removed: res.removed });
  }
  if (files.length) files.push({ name: 'PUBLISH-REPORT.json', data: JSON.stringify({ generatedAt: now.toISOString(), report }, null, 2) });
  return { files, report, zip: files.length ? makeZip(files, now) : null };
}

module.exports = { buildBundle, fromDbRow };
