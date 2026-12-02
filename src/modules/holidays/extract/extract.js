'use strict';
/** Turns fetched source content into a draft JSON file for one target. Pure given its inputs. */
const { parseCandidates } = require('../ingestion/parse');
const { buildRecord } = require('../publish/generate');
const { validateExtract } = require('./validate');

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const pad = (n) => String(n).padStart(2, '0');
const today = (now) => `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}`;

/** Category-specific meaning of an extracted row. */
function rowDefaults(target) {
  switch (target.category) {
    case 'central': return { category: 'national', scope: 'all-india', holidayType: 'gazetted', regionLabel: 'All India' };
    case 'bank': return { category: 'bank', scope: 'all-india', holidayType: 'closed', holidayClass: 'bank', regionLabel: 'All India (banks)' };
    case 'school-central': return { category: 'school', scope: 'board', holidayType: 'observance', holidayClass: 'school', regionLabel: `${target.code} schools` };
    case 'school-state': return { category: 'school', scope: 'board', holidayType: 'observance', holidayClass: 'school', regionLabel: `${target.name}` };
    default: return { category: 'festival', scope: 'state', holidayType: 'gazetted', regionLabel: target.name.replace(' government holidays', '') };
  }
}

function extractToFile({ raw, kind, source, target, year, now = new Date() }) {
  const found = parseCandidates(raw, { ...source, kind: kind === 'pdf' ? 'pdf' : 'html' }, [year]);
  const d = rowDefaults(target);
  const used = new Set();
  const holidays = found.map((c) => {
    let id = `${slug(c.title)}-${c.date}`;
    while (used.has(id)) id += '-x';
    used.add(id);
    const states = target.category === 'state' ? [target.code] : target.category === 'school-state' ? [target.code] : undefined;
    return buildRecord({
      id, title: c.title, date: c.date, category: d.category, scope: d.scope, holidayType: d.holidayType,
      holidayClass: d.holidayClass, regionLabel: d.regionLabel, sourceName: source.name, sourceUrl: source.url,
      states, tags: [d.category, `confidence:${c.confidence}`], description: c.rawExcerpt || '',
    });
  }).sort((a, b) => a.date.localeCompare(b.date));

  const file = {
    code: target.code, name: target.name, year, updatedAt: today(now), country: 'IN',
    sourceNote: `Extracted from ${source.name} (${kind}) on ${today(now)}. Draft: needs admin review before publishing.`,
    holidays, counts: { total: holidays.length },
  };
  return { file, validation: validateExtract(file, { year }) };
}

module.exports = { extractToFile, rowDefaults };
