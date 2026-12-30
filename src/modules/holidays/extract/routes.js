'use strict';
const express = require('express');
const prisma = require('../../../lib/prisma');
const { authMiddleware: auth } = require('../../../core/middlewares/auth.middleware');
const { listTargets } = require('./targets');
const { fetchDocument } = require('./fetch');
const { extractTarget, buildCoverage, saveEdited, extractMany } = require('./service');
const { syncTarget, approveTarget } = require('./sync');
const { getSeedSources } = require('../ingestion/sources.seed');

const router = express.Router();
const yearOf = (v) => { const y = Number(v); return Number.isInteger(y) && y >= 2020 && y <= 2100 ? y : null; };
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error('holiday-extract', e); res.status(500).json({ message: 'Extract request failed', error: e.message }); });

// GET /api/holiday-extract/coverage?year=2027
router.get('/coverage', auth, wrap(async (req, res) => {
  const year = yearOf(req.query.year); if (!year) return res.status(400).json({ message: 'year is required' });
  res.json({ year, targets: await buildCoverage({ prisma, year }) });
}));

// POST /api/holiday-extract/extract { key, year }
router.post('/extract', auth, wrap(async (req, res) => {
  const year = yearOf(req.body?.year); const key = String(req.body?.key || '');
  const target = year && listTargets(year).find((t) => t.key === key);
  if (!target) return res.status(400).json({ message: 'Unknown target key or year' });
  const sources = await prisma.holidaySource.findMany();
  const row = await extractTarget({ prisma, fetchDocument, target, sources, year });
  res.json(row);
}));

// POST /api/holiday-extract/extract-all { year, category? }
router.post('/extract-all', auth, wrap(async (req, res) => {
  const year = yearOf(req.body?.year); if (!year) return res.status(400).json({ message: 'year is required' });
  const cat = req.body?.category;
  const targets = listTargets(year).filter((t) => !cat || cat === 'all' || t.category === cat);
  const sources = await prisma.holidaySource.findMany();
  const results = await extractMany({ targets, run: (target) => extractTarget({ prisma, fetchDocument, target, sources, year }) });
  const tally = results.reduce((a, r) => { a[r.status] = (a[r.status] || 0) + 1; return a; }, {});
  res.json({ year, total: results.length, tally, valid: results.filter((r) => r.valid).length });
}));

// POST /api/holiday-extract/sync { year, keys: [] }  -> checks sources for changes (send keys in small batches)
router.post('/sync', auth, wrap(async (req, res) => {
  const year = yearOf(req.body?.year); if (!year) return res.status(400).json({ message: 'year is required' });
  const keys = Array.isArray(req.body?.keys) ? req.body.keys.map(String).slice(0, 10) : [];
  const targets = listTargets(year).filter((t) => keys.includes(t.key));
  if (!targets.length) return res.status(400).json({ message: 'keys are required' });
  const sources = await prisma.holidaySource.findMany();
  const results = await extractMany({ targets, run: (target) => syncTarget({ prisma, fetchDocument, target, sources }) });
  res.json({ results });
}));

// POST /api/holiday-extract/approve { year, key }  -> the admin has reviewed the changed source
router.post('/approve', auth, wrap(async (req, res) => {
  const year = yearOf(req.body?.year); const key = String(req.body?.key || '');
  const target = year && listTargets(year).find((t) => t.key === key);
  if (!target) return res.status(400).json({ message: 'Unknown target key or year' });
  const sources = await prisma.holidaySource.findMany();
  res.json(await approveTarget({ prisma, target, sources, reviewer: req.user?.email || 'admin' }));
}));

// GET /api/holiday-extract/result?key=state:MH&year=2027
router.get('/result', auth, wrap(async (req, res) => {
  const year = yearOf(req.query.year); const key = String(req.query.key || '');
  const row = year && await prisma.holidayExtract.findUnique({ where: { targetKey_year: { targetKey: key, year } } });
  if (!row) return res.status(404).json({ message: 'Nothing extracted yet' });
  res.json(row);
}));

// PUT /api/holiday-extract/result { key, year, json }  (admin-edited JSON, re-validated on the server)
router.put('/result', auth, wrap(async (req, res) => {
  const year = yearOf(req.body?.year); const key = String(req.body?.key || '');
  if (!year || !listTargets(year).some((t) => t.key === key) || typeof req.body?.json !== 'string') return res.status(400).json({ message: 'key, year and json are required' });
  res.json(await saveEdited({ prisma, key, year, jsonText: req.body.json }));
}));

// POST /api/holiday-extract/seed-sources  -> adds standard source rows that do not exist yet (matched by url)
router.post('/seed-sources', auth, wrap(async (_req, res) => {
  let created = 0;
  for (const s of getSeedSources()) {
    if (await prisma.holidaySource.findFirst({ where: { url: s.url } })) continue;
    await prisma.holidaySource.create({ data: s }); created++;
  }
  res.json({ created });
}));

module.exports = router;
