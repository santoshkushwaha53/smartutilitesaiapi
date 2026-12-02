'use strict';
const fs = require('fs');
const path = require('path');
const { buildRecord, targetsFor, patchFile, validateFile, serialize } = require('./generate');

/**
 * Apply approved records to a static holidays folder (the website's src/assets/holidays).
 * Only files that actually change are written. Returns a per-file report.
 * `dryRun` computes everything and writes nothing.
 */
function publishToFolder(root, approved, { removeIds = [], dryRun = false, now = new Date() } = {}) {
  const plan = new Map(); // path -> { upserts, removeIds }
  const add = (p, key, val) => {
    if (!plan.has(p)) plan.set(p, { upserts: [], removeIds: [] });
    plan.get(p)[key].push(val);
  };
  for (const a of approved) {
    const rec = buildRecord(a);
    for (const t of targetsFor(a)) add(t.path, 'upserts', rec);
  }
  for (const r of removeIds) for (const t of targetsFor(r.target || r)) add(t.path, 'removeIds', r.id || r);

  const report = [];
  for (const [rel, ops] of plan) {
    const abs = path.join(root, rel);
    if (!fs.existsSync(abs)) { report.push({ file: rel, status: 'skipped', reason: 'file does not exist; create the base file first' }); continue; }
    const prev = JSON.parse(fs.readFileSync(abs, 'utf8'));
    const res = patchFile(prev, ops, { now });
    const errors = validateFile(res.json, prev);
    if (errors.length) { report.push({ file: rel, status: 'refused', errors }); continue; }
    if (!res.changed) { report.push({ file: rel, status: 'unchanged' }); continue; }
    if (!dryRun) fs.writeFileSync(abs, serialize(res.json));
    report.push({ file: rel, status: dryRun ? 'would-write' : 'written', added: res.added, replaced: res.replaced, removed: res.removed });
  }
  return report;
}

module.exports = { publishToFolder };
