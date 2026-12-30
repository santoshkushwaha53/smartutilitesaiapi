'use strict';
/** Validation for a verification record. Pure, so it can be tested without a database. */
const STATUSES = ['verified', 'published', 'pending'];
const KEY = /^(bank|post|(state|school-central|school-state|university):[A-Za-z0-9_-]{1,40})$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const yearOf = (v) => { const y = Number(v); return Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : null; };
const text = (v, max) => String(v ?? '').trim().slice(0, max);

function cleanRecord(body = {}, today = new Date().toISOString().slice(0, 10)) {
  const year = yearOf(body.year);
  const key = String(body.key || '');
  if (!year || !KEY.test(key)) return { error: 'Unknown year or key' };
  const status = String(body.status || '');
  if (!STATUSES.includes(status)) return { error: 'Status must be verified, published or pending' };
  const sourceUrl = text(body.sourceUrl, 600);
  if (sourceUrl && !/^https?:\/\/\S+$/i.test(sourceUrl)) return { error: 'Source link must start with http:// or https://' };
  if (status !== 'pending' && !sourceUrl) return { error: 'A source link is needed to mark a list verified or published' };
  const publishedOn = text(body.publishedOn, 10);
  if (publishedOn && !DATE.test(publishedOn)) return { error: 'Published date must look like 2026-12-30' };
  return {
    year, key,
    data: { status, sourceUrl, publishedOn, sourceLabel: text(body.sourceLabel, 200), note: text(body.note, 500), checkedOn: status === 'pending' ? '' : today },
  };
}

module.exports = { cleanRecord, yearOf, STATUSES };
