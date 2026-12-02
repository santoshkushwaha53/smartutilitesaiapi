'use strict';
/**
 * Every static JSON file the site reads, as a list of "targets" the admin can extract into.
 * Pure: no database, no network. Paths are relative to src/assets/holidays.
 */
const { ALL_STATE_CODES } = require('../ingestion/sources.seed');
const { stateFileCode, schoolBoardCode } = require('../publish/generate');

const STATE_NAMES = {
  AP: 'Andhra Pradesh', AR: 'Arunachal Pradesh', AS: 'Assam', BR: 'Bihar', CG: 'Chhattisgarh', GA: 'Goa',
  GJ: 'Gujarat', HR: 'Haryana', HP: 'Himachal Pradesh', JH: 'Jharkhand', KA: 'Karnataka', KL: 'Kerala',
  MP: 'Madhya Pradesh', MH: 'Maharashtra', MN: 'Manipur', ML: 'Meghalaya', MZ: 'Mizoram', NL: 'Nagaland',
  OD: 'Odisha', PB: 'Punjab', RJ: 'Rajasthan', SK: 'Sikkim', TN: 'Tamil Nadu', TG: 'Telangana', TR: 'Tripura',
  UP: 'Uttar Pradesh', UK: 'Uttarakhand', WB: 'West Bengal', AN: 'Andaman and Nicobar Islands', CH: 'Chandigarh',
  DN: 'Dadra and Nagar Haveli and Daman and Diu', DL: 'Delhi', JK: 'Jammu and Kashmir', LA: 'Ladakh',
  LD: 'Lakshadweep', PY: 'Puducherry',
};
const CENTRAL_BOARDS = ['CBSE', 'CISCE', 'KVS', 'NIOS', 'NVS'];
const CATEGORIES = ['central', 'state', 'bank', 'school-central', 'school-state'];

function listTargets(year) {
  const out = [
    { key: 'central', category: 'central', code: 'IN', name: 'Central Government (DoPT)', path: `${year}/national/india_holidays_${year}_central_only.json` },
    { key: 'bank', category: 'bank', code: 'RBI', name: 'Banks (RBI / NI Act)', path: `${year}/bank/india_holidays_${year}_rbi_bank.json` },
  ];
  for (const b of CENTRAL_BOARDS) {
    out.push({ key: `school-central:${b}`, category: 'school-central', code: b, name: `${b} school calendar`, path: `${year}/schools-holidays/central_boards/${b}.json` });
  }
  for (const c of ALL_STATE_CODES) {
    const f = stateFileCode(c);
    out.push({ key: `state:${f}`, category: 'state', code: f, name: `${STATE_NAMES[f] || f} government holidays`, path: `${year}/state/${f}_${year}.json` });
  }
  for (const c of ALL_STATE_CODES) {
    const b = schoolBoardCode(stateFileCode(c));
    out.push({ key: `school-state:${b}`, category: 'school-state', code: b, name: `${STATE_NAMES[stateFileCode(c)] || b} school calendar`, path: `${year}/schools-holidays/state_boards/${b}.json` });
  }
  return out;
}

/** Which HolidaySource row feeds which target. Central boards keep their board code in stateCode. */
function sourceMatchesTarget(source, target) {
  const sc = String(source.stateCode || '').toUpperCase();
  switch (target.category) {
    case 'central': return source.scope === 'central';
    case 'bank': return source.scope === 'bank';
    case 'school-central': return source.scope === 'school-central' && sc === target.code;
    case 'state': return source.scope === 'state' && stateFileCode(sc) === target.code;
    case 'school-state': return source.scope === 'school-state' && schoolBoardCode(stateFileCode(sc)) === target.code;
    default: return false;
  }
}

module.exports = { listTargets, sourceMatchesTarget, STATE_NAMES, CENTRAL_BOARDS, CATEGORIES };
