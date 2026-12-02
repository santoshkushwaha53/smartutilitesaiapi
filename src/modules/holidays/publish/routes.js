'use strict';
const express = require('express');
const { PrismaClient } = require('@prisma/client');
const { authMiddleware } = require('../../../core/middlewares/auth.middleware');
const { buildBundle, fromDbRow } = require('./bundle');

const router = express.Router();
const prisma = new PrismaClient();
const SITE_BASE_URL = (process.env.SITE_BASE_URL || 'https://indiapublicholidays.com').replace(/\/$/, '');

const fetchText = async (rel) => {
  const res = await fetch(`${SITE_BASE_URL}/assets/holidays/${rel}`, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
};

// GET /api/holiday-publish/preview?year=2027  -> what would change, nothing written
router.get('/preview', authMiddleware, async (req, res) => {
  try {
    const year = Number(req.query.year);
    if (!Number.isFinite(year)) return res.status(400).json({ message: 'year is required' });
    const rows = await prisma.holiday.findMany({ where: { year } });
    const out = await buildBundle(rows.map(fromDbRow), { fetchText });
    res.json({ year, approvedRows: rows.length, report: out.report });
  } catch (e) { console.error('holiday-publish preview', e); res.status(500).json({ message: 'Preview failed' }); }
});

// GET /api/holiday-publish/bundle?year=2027  -> ZIP of changed files, same folder layout as src/assets/holidays
router.get('/bundle', authMiddleware, async (req, res) => {
  try {
    const year = Number(req.query.year);
    if (!Number.isFinite(year)) return res.status(400).json({ message: 'year is required' });
    const rows = await prisma.holiday.findMany({ where: { year } });
    const out = await buildBundle(rows.map(fromDbRow), { fetchText });
    if (!out.zip) return res.status(200).json({ message: 'Nothing to publish: static files already match approved data', report: out.report });
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="holidays-${year}-update.zip"`, 'X-Publish-Files': String(out.files.length - 1) });
    res.send(out.zip);
  } catch (e) { console.error('holiday-publish bundle', e); res.status(500).json({ message: 'Bundle failed' }); }
});

module.exports = router;
