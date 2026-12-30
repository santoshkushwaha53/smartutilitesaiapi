'use strict';
const express = require('express');
const prisma = require('../../../lib/prisma');
const { authMiddleware: auth } = require('../../../core/middlewares/auth.middleware');
const { yearOf, cleanRecord } = require('./record');

const router = express.Router();
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error('holiday-verification', e); res.status(500).json({ message: 'Verification request failed' }); });
const FIELDS = 'status,checkedOn,publishedOn,sourceUrl,sourceLabel,note,updatedAt'.split(',');
const pub = (row) => ({ key: row.targetKey, ...Object.fromEntries(FIELDS.map((f) => [f, row[f]])) });

// GET /api/holiday-verification?year=2027  (public: the same facts are shown on the public pages)
router.get('/', wrap(async (req, res) => {
  const year = yearOf(req.query.year); if (!year) return res.status(400).json({ message: 'year is required' });
  const rows = await prisma.holidayVerification.findMany({ where: { year } });
  res.set('Cache-Control', 'no-cache');
  res.json({ year, records: rows.map(pub) });
}));

// PUT /api/holiday-verification { year, key, status, sourceUrl, sourceLabel, publishedOn, note }  (admin)
router.put('/', auth, wrap(async (req, res) => {
  const { error, year, key, data } = cleanRecord(req.body);
  if (error) return res.status(400).json({ message: error });
  data.updatedBy = req.user?.email || 'admin';
  data.updatedAt = new Date();
  const row = await prisma.holidayVerification.upsert({
    where: { year_targetKey: { year, targetKey: key } },
    update: data,
    create: { year, targetKey: key, ...data },
  });
  res.json(pub(row));
}));

module.exports = router;
