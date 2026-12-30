'use strict';
const crypto = require('crypto');
const { listTargets, sourceMatchesTarget } = require('./targets');
const { extractToFile } = require('./extract');
const { validateExtract } = require('./validate');
const { hasUpdate } = require('./sync');

const newId = () => crypto.randomUUID();

/** Extract one target from its sources, store the draft JSON, update source bookkeeping. Never throws for a bad source. */
async function extractTarget({ prisma, fetchDocument, target, sources, year, now = new Date() }) {
  const mine = sources.filter((s) => s.isActive && sourceMatchesTarget(s, target))
    .sort((a, b) => Number(b.isOfficial) - Number(a.isOfficial));
  const base = { targetKey: target.key, year };

  const save = async (data) => {
    const row = { ...base, sourceId: null, docKind: null, status: 'ok', message: null, json: null, valid: false, errorCount: 0, rowCount: 0, contentHash: null, ...data };
    const existing = await prisma.holidayExtract.findUnique({ where: { targetKey_year: { targetKey: target.key, year } } });
    if (existing) return prisma.holidayExtract.update({ where: { id: existing.id }, data: { ...row, updatedAt: now } });
    return prisma.holidayExtract.create({ data: { id: newId(), ...row } });
  };

  if (!mine.length) return save({ status: 'no-source', message: 'No active source is set for this target. Add a source URL first.' });

  let best = null;
  const problems = [];
  for (const source of mine) {
    try {
      const doc = await fetchDocument(source.url);
      const changed = doc.hash !== source.contentHash;
      await prisma.holidaySource.update({ where: { id: source.id }, data: {
        kind: doc.kind, lastCheckedAt: now, lastSuccessAt: now, lastError: null, contentHash: doc.hash,
        ...(changed ? { contentChangedAt: now } : {}), remoteLastModified: doc.remoteLastModified,
      } });
      if (doc.kind === 'image') { problems.push(`${source.name}: image source, OCR is not enabled`); best = best || { status: 'unsupported-image', source, doc }; continue; }
      const { file, validation } = extractToFile({ raw: doc.text, kind: doc.kind, source, target, year, now });
      const cand = { status: 'ok', source, doc, file, validation };
      if (!best || best.status !== 'ok' || file.holidays.length > best.file.holidays.length) best = cand;
      if (file.holidays.length > 0) break;
    } catch (e) {
      problems.push(`${source.name}: ${e.message}`);
      await prisma.holidaySource.update({ where: { id: source.id }, data: { lastCheckedAt: now, lastError: String(e.message).slice(0, 300) } }).catch(() => {});
    }
  }

  if (!best) return save({ status: 'fetch-failed', message: problems.join(' | ').slice(0, 500) });
  if (best.status === 'unsupported-image') return save({ status: 'unsupported-image', sourceId: best.source.id, docKind: 'image', contentHash: best.doc.hash, message: problems.join(' | ') });
  const msg = best.file.holidays.length === 0 ? 'Source fetched but no dated holiday rows were found for this year.' : null;
  return save({
    status: best.file.holidays.length ? 'ok' : 'empty', message: msg, sourceId: best.source.id, docKind: best.doc.kind,
    json: JSON.stringify(best.file, null, 2), valid: best.validation.valid, errorCount: best.validation.errors.length,
    rowCount: best.file.holidays.length, contentHash: best.doc.hash,
  });
}

/** Targets joined with their source and latest extract. */
async function buildCoverage({ prisma, year }) {
  const [sources, extracts] = await Promise.all([
    prisma.holidaySource.findMany(),
    prisma.holidayExtract.findMany({ where: { year }, select: { targetKey: true, status: true, message: true, valid: true, errorCount: true, rowCount: true, docKind: true, updatedAt: true } }),
  ]);
  const byKey = new Map(extracts.map((e) => [e.targetKey, e]));
  return listTargets(year).map((t) => {
    const srcs = sources.filter((s) => sourceMatchesTarget(s, t)).sort((a, b) => Number(b.isOfficial) - Number(a.isOfficial));
    const s = srcs[0] || null;
    return { ...t, sourceCount: srcs.length,
      source: s && { id: s.id, name: s.name, url: s.url, kind: s.kind, isOfficial: s.isOfficial, isActive: s.isActive, lastCheckedAt: s.lastCheckedAt, lastError: s.lastError, contentChangedAt: s.contentChangedAt, remoteLastModified: s.remoteLastModified, reviewedAt: s.reviewedAt },
      updateAvailable: srcs.some(hasUpdate),
      extract: byKey.get(t.key) || null };
  });
}

/** Re-validate and store admin-edited JSON. */
async function saveEdited({ prisma, key, year, jsonText, now = new Date() }) {
  let parsed;
  try { parsed = JSON.parse(jsonText); } catch (e) { return { ok: false, validation: { valid: false, errors: [{ path: '$', message: `Not valid JSON: ${e.message}` }], warnings: [] } }; }
  const validation = validateExtract(parsed, { year });
  const rows = Array.isArray(parsed.holidays) ? parsed.holidays.length : 0;
  const existing = await prisma.holidayExtract.findUnique({ where: { targetKey_year: { targetKey: key, year } } });
  const data = { json: JSON.stringify(parsed, null, 2), valid: validation.valid, errorCount: validation.errors.length, rowCount: rows, status: 'ok', message: 'Edited by admin', updatedAt: now };
  if (existing) await prisma.holidayExtract.update({ where: { id: existing.id }, data });
  else await prisma.holidayExtract.create({ data: { id: newId(), targetKey: key, year, ...data } });
  return { ok: true, validation };
}

/** Run many targets with small concurrency. */
async function extractMany({ targets, concurrency = 3, run }) {
  const out = []; let i = 0;
  const worker = async () => { while (i < targets.length) { const t = targets[i++]; out.push(await run(t)); } };
  await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, worker));
  return out;
}

module.exports = { extractTarget, buildCoverage, saveEdited, extractMany };
