'use strict';
/**
 * "Sync": fetch each target's sources once and note whether they differ from what an admin last reviewed.
 * It never changes holiday data; it only records fingerprints.
 */
const crypto = require('crypto');
const { sourceMatchesTarget } = require('./targets');

/**
 * Pages carry scripts, tokens and counters that differ on every request, so web pages are
 * fingerprinted on their visible text only. PDFs and images use the file's own hash.
 */
function fingerprintOf(doc) {
  if (doc.kind !== 'html' && doc.kind !== 'rss') return doc.hash;
  const text = String(doc.text || '')
    .replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<lastBuildDate>[\s\S]*?<\/lastBuildDate>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return crypto.createHash('sha256').update(text).digest('hex');
}

const hasUpdate = (s) => Boolean(s.fingerprint && s.reviewedFingerprint && s.fingerprint !== s.reviewedFingerprint);
const sourcesFor = (sources, target) => sources.filter((s) => s.isActive && sourceMatchesTarget(s, target));

async function syncTarget({ prisma, fetchDocument, target, sources, now = new Date() }) {
  const mine = sourcesFor(sources, target);
  if (!mine.length) return { key: target.key, status: 'no-source' };
  let checked = 0, updated = 0, baseline = 0;
  const errors = [];
  for (const source of mine) {
    try {
      const doc = await fetchDocument(source.url);
      const fingerprint = fingerprintOf(doc);
      const first = !source.reviewedFingerprint;
      const data = { fingerprint, lastCheckedAt: now, lastSuccessAt: now, lastError: null, remoteLastModified: doc.remoteLastModified };
      if (source.fingerprint && source.fingerprint !== fingerprint) data.contentChangedAt = now;
      if (first) data.reviewedFingerprint = fingerprint; // the first check is the starting point
      await prisma.holidaySource.update({ where: { id: source.id }, data });
      Object.assign(source, data);
      checked++;
      if (first) baseline++;
      else if (hasUpdate(source)) updated++;
    } catch (e) {
      errors.push(`${source.name}: ${e.message}`);
      await prisma.holidaySource.update({ where: { id: source.id }, data: { lastCheckedAt: now, lastError: String(e.message).slice(0, 300) } }).catch(() => {});
    }
  }
  const status = updated ? 'update-available' : !checked ? 'failed' : baseline === checked ? 'baseline' : 'no-change';
  return { key: target.key, status, errors };
}

/** Admin has looked at the change: the current fingerprint becomes the new starting point. */
async function approveTarget({ prisma, target, sources, reviewer, now = new Date() }) {
  let approved = 0;
  for (const source of sourcesFor(sources, target).filter(hasUpdate)) {
    await prisma.holidaySource.update({ where: { id: source.id }, data: { reviewedFingerprint: source.fingerprint, reviewedAt: now, reviewedBy: reviewer } });
    approved++;
  }
  return { key: target.key, approved };
}

module.exports = { fingerprintOf, hasUpdate, syncTarget, approveTarget };
