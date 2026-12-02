'use strict';
/**
 * Validates an extracted file against what the site loader expects.
 * The Angular admin carries a port of these exact rules (holiday-json-validator.ts);
 * both run against test/fixtures so they cannot drift silently.
 */
const SCOPES = new Set(['all-india', 'central', 'state', 'board', 'bank', 'city']);
const TYPES = new Set(['gazetted', 'restricted', 'seasonal', 'observance', 'weekly-off', 'closed', 'vacation', 'religious']);
const TONES = new Set(['green', 'saff', 'blue', 'gray', 'red', 'purple']);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const STATE_CODES = new Set(['AN','AP','AR','AS','BR','CG','CH','DL','DN','DD','GA','GJ','HP','HR','JH','JK','KA','KL','LA','LD','MH','ML','MN','MP','MZ','NL','OD','PB','PY','RJ','SK','TG','TS','TN','TR','UK','UP','WB','ALL']);

function validDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function validateExtract(file, { year } = {}) {
  const errors = [];
  const warnings = [];
  const err = (path, msg) => errors.push({ path, message: msg });
  const warn = (path, msg) => warnings.push({ path, message: msg });

  if (!file || typeof file !== 'object' || Array.isArray(file)) return { valid: false, errors: [{ path: '$', message: 'Root must be a JSON object' }], warnings };
  if (!Number.isInteger(file.year)) err('year', 'year must be an integer');
  else if (year && file.year !== year) err('year', `year is ${file.year}, expected ${year}`);
  if (typeof file.updatedAt !== 'string' || !validDate(file.updatedAt)) err('updatedAt', 'updatedAt must be a real YYYY-MM-DD date');
  if (!Array.isArray(file.holidays)) { err('holidays', 'holidays must be an array'); return { valid: false, errors, warnings }; }
  if (file.holidays.length === 0) warn('holidays', 'No holidays were extracted');
  if (file.counts && typeof file.counts.total === 'number' && file.counts.total !== file.holidays.length) {
    err('counts.total', `counts.total is ${file.counts.total} but there are ${file.holidays.length} rows`);
  }

  const ids = new Set();
  const keys = new Set();
  let prev = '';
  file.holidays.forEach((r, i) => {
    const p = `holidays[${i}]`;
    if (!r || typeof r !== 'object') return err(p, 'row must be an object');
    if (typeof r.id !== 'string' || !r.id.trim()) err(`${p}.id`, 'id is required');
    else if (ids.has(r.id)) err(`${p}.id`, `duplicate id "${r.id}"`); else ids.add(r.id);
    if (typeof r.title !== 'string' || r.title.trim().length < 3) err(`${p}.title`, 'title is required (3+ characters)');
    if (typeof r.date !== 'string' || !validDate(r.date)) err(`${p}.date`, 'date must be a real YYYY-MM-DD date');
    else {
      if (file.year && Number(r.date.slice(0, 4)) !== file.year) err(`${p}.date`, `date ${r.date} is outside ${file.year}`);
      if (r.date < prev) warn(`${p}.date`, 'rows are not sorted by date');
      prev = r.date;
      const k = `${r.date}|${String(r.title).toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
      if (keys.has(k)) err(p, `duplicate holiday "${r.title}" on ${r.date}`); else keys.add(k);
    }
    if (!SCOPES.has(r.holidayScope)) err(`${p}.holidayScope`, `holidayScope "${r.holidayScope}" is not one of ${[...SCOPES].join(', ')}`);
    if (!TYPES.has(r.holidayType)) err(`${p}.holidayType`, `holidayType "${r.holidayType}" is not one of ${[...TYPES].join(', ')}`);
    for (const f of ['isNationalHoliday', 'isGazettedHoliday', 'isRestrictedHoliday', 'isSeasonalHoliday']) {
      if (r[f] === undefined) warn(`${p}.${f}`, `${f} is missing (the site will derive it)`);
      else if (typeof r[f] !== 'boolean') err(`${p}.${f}`, `${f} must be true or false`);
    }
    if (!Array.isArray(r.tags)) err(`${p}.tags`, 'tags must be an array');
    if (!r.uiMeta || typeof r.uiMeta.badge !== 'string') err(`${p}.uiMeta`, 'uiMeta.badge is required');
    else if (r.uiMeta.tone && !TONES.has(r.uiMeta.tone)) warn(`${p}.uiMeta.tone`, `unknown tone "${r.uiMeta.tone}"`);
    if (r.states !== undefined) {
      if (!Array.isArray(r.states)) err(`${p}.states`, 'states must be an array');
      else r.states.forEach((s) => { if (!STATE_CODES.has(s)) err(`${p}.states`, `unknown state code "${s}"`); });
    }
    if (r.sourceUrl && !/^https?:\/\//i.test(r.sourceUrl)) err(`${p}.sourceUrl`, 'sourceUrl must start with http(s)://');
  });
  return { valid: errors.length === 0, errors, warnings };
}

module.exports = { validateExtract, validDate };
