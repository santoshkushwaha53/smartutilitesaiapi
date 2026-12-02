'use strict';
/**
 * Holiday publisher: turns approved holiday records into the static JSON files
 * the website loads from /assets/holidays. Pure functions, no database, no network.
 *
 * Design: every file is PATCHED, not rebuilt. We keep the file's own metadata
 * (sourceNote, officialSourceRefs, lookup, uiSchema...) and replace only the
 * `holidays` rows that this approval touches, then refresh updatedAt and counts.
 */

// State codes differ between file sets (state files: DN, TG; school state boards: DD, TS).
const STATE_FILE_CODE = { TS: 'TG', DD: 'DN' };
const SCHOOL_BOARD_CODE = { TG: 'TS', DN: 'DD' };
const stateFileCode = (c) => STATE_FILE_CODE[String(c || '').toUpperCase()] || String(c || '').toUpperCase();
const schoolBoardCode = (c) => SCHOOL_BOARD_CODE[String(c || '').toUpperCase()] || String(c || '').toUpperCase();

const BADGES = {
  gazetted: { badge: 'Gazetted Holiday', tone: 'green' },
  restricted: { badge: 'Restricted Holiday', tone: 'saff' },
  seasonal: { badge: 'Seasonal Holiday', tone: 'saff' },
  observance: { badge: 'Observance', tone: 'blue' },
  'weekly-off': { badge: 'Weekly Off', tone: 'gray' },
};

/** Flags are derived from two admin-chosen values: holidayType and scope. Admins never type them. */
function deriveFlags({ holidayType, scope, category }) {
  const t = String(holidayType || '').toLowerCase();
  const national = scope === 'all-india' && category === 'national';
  return {
    isNationalHoliday: national,
    isGazettedHoliday: t === 'gazetted',
    isRestrictedHoliday: t === 'restricted',
    isSeasonalHoliday: t === 'seasonal',
  };
}

/** Approved record (as stored) -> the row shape the site expects. `extra` keeps any fields we do not model. */
function buildRecord(a) {
  const category = String(a.category || a.type || 'festival').toLowerCase();
  const holidayType = String(a.holidayType || 'gazetted').toLowerCase();
  const states = Array.isArray(a.states) ? a.states.map((s) => stateFileCode(s)) : [];
  const scope = a.scope || (category === 'national' ? 'all-india' : 'state');
  const flags = deriveFlags({ holidayType, scope, category });
  const badge = BADGES[holidayType] || BADGES.observance;
  const rec = {
    id: a.id || a.slug,
    title: a.title,
    date: a.date,
    type: category,
    description: a.description || '',
    holidayScope: scope,
    holidayType,
    holidayClass: a.holidayClass || category,
    ...flags,
    regionLabel: a.regionLabel || (scope === 'all-india' ? 'All India' : ''),
    sourceType: a.sourceName || a.sourceType || '',
    ...(a.sourceUrl ? { sourceUrl: a.sourceUrl } : {}),
    ...(states.length ? { states } : {}),
    tags: a.tags || [],
    uiMeta: a.uiMeta || { badge: a.provisional ? `${badge.badge} (provisional)` : badge.badge, tone: badge.tone, emoji: a.emoji || '' },
  };
  if (a.provisional) rec.dateApproximate = true;
  return { ...(a.extra || {}), ...rec };
}

const pad = (n) => String(n).padStart(2, '0');
const yearOf = (d) => Number(String(d).slice(0, 4));

/** Which static files must be regenerated when this record is approved, changed or withdrawn. */
function targetsFor(a) {
  const year = a.year || yearOf(a.date);
  const category = String(a.category || a.type || '').toLowerCase();
  const states = (a.states || []).map(stateFileCode);
  const out = [{ kind: 'all', year, path: `holidays-${year}.json` }];
  if (category === 'national' || a.scope === 'all-india') {
    out.push({ kind: 'national', year, path: `${year}/national/india_holidays_${year}_central_only.json` });
    // central holidays also appear in every state file and board file; callers pass states=[] for all-India
  }
  if (category === 'bank') out.push({ kind: 'bank', year, path: `${year}/bank/india_holidays_${year}_rbi_bank.json` });
  for (const c of states) out.push({ kind: 'state', year, code: c, path: `${year}/state/${c}_${year}.json` });
  if (category === 'school') {
    for (const c of (a.states || [])) out.push({ kind: 'stateBoard', year, code: schoolBoardCode(c), path: `${year}/schools-holidays/state_boards/${schoolBoardCode(c)}.json` });
    if (a.board) out.push({ kind: 'centralBoard', year, code: a.board, path: `${year}/schools-holidays/central_boards/${a.board}.json` });
  }
  return out;
}

/**
 * Patch one file. `base` = the current parsed file; `upserts` = site rows to add/replace by id;
 * `removeIds` = ids to take out (rejected after publish, or withdrawn).
 * Returns { json, changed, added, replaced, removed }.
 */
function patchFile(base, { upserts = [], removeIds = [] } = {}, { now = new Date() } = {}) {
  const file = JSON.parse(JSON.stringify(base));
  const rows = Array.isArray(file.holidays) ? file.holidays : [];
  const byId = new Map(rows.map((r, i) => [r.id, i]));
  let added = 0, replaced = 0, removed = 0;

  const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const byKey = new Map(rows.map((r, i) => [`${r.date}|${norm(r.title)}`, i]));
  for (const r of upserts) {
    if (byId.has(r.id)) { rows[byId.get(r.id)] = r; replaced++; continue; }
    // Same holiday, same date, different id (e.g. a database id vs the file's id): replace it, keep the file's id.
    const k = `${r.date}|${norm(r.title)}`;
    if (byKey.has(k)) { const i = byKey.get(k); rows[i] = { ...r, id: rows[i].id }; replaced++; continue; }
    byKey.set(k, rows.length); byId.set(r.id, rows.length); rows.push(r); added++;
  }
  const drop = new Set(removeIds);
  const kept = rows.filter((r) => { if (drop.has(r.id)) { removed++; return false; } return true; });
  kept.sort((a, b) => String(a.date).localeCompare(String(b.date))); // stable: same-date rows keep their existing order

  const changed = added + replaced + removed > 0;
  const before = JSON.stringify(base.holidays || []);
  file.holidays = kept;
  const reallyChanged = changed && JSON.stringify(kept) !== before;
  if (reallyChanged) {
    file.updatedAt = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;
    if (file.counts && typeof file.counts.total === 'number') file.counts.total = kept.length;
  }
  return { json: file, changed: reallyChanged, added, replaced, removed };
}

/** Guard: refuse to publish a file that lost too many rows or has malformed rows. */
function validateFile(next, prev, { maxDrop = 0.1 } = {}) {
  const errors = [];
  const n = (next.holidays || []).length, p = (prev?.holidays || []).length;
  if (p >= 10 && n < p * (1 - maxDrop)) errors.push(`row count fell from ${p} to ${n}`);
  const ids = new Set();
  for (const r of next.holidays || []) {
    if (!r.id || !r.title || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.date))) errors.push(`bad row: ${JSON.stringify({ id: r.id, title: r.title, date: r.date })}`);
    if (ids.has(r.id)) errors.push(`duplicate id ${r.id}`);
    ids.add(r.id);
  }
  return errors;
}

const serialize = (json) => JSON.stringify(json, null, 2) + '\n';

module.exports = { buildRecord, deriveFlags, targetsFor, patchFile, validateFile, serialize, stateFileCode, schoolBoardCode };
