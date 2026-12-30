'use strict';
const express = require('express');
const prisma = require('../../lib/prisma');
const { authMiddleware: auth } = require('../../core/middlewares/auth.middleware');

const router = express.Router();
const wrap = (fn) => (req, res) => fn(req, res).catch((e) => { console.error('observances', e); res.status(500).json({ error: 'Request failed' }); });

// GET /api/observances/settings  (public: which days are switched off)
router.get('/settings', wrap(async (_req, res) => {
  const rows = await prisma.$queryRaw`SELECT "slug" FROM "ObservanceSetting" WHERE "enabled" = false`;
  res.set('Cache-Control', 'no-cache');
  res.json({ off: rows.map((r) => r.slug) });
}));

// PUT /api/observances/settings { slug, enabled }  (admin)
router.put('/settings', auth, wrap(async (req, res) => {
  const { slug, enabled } = req.body || {};
  if (typeof slug !== 'string' || !/^[a-z0-9-]{3,60}$/.test(slug) || typeof enabled !== 'boolean') {
    return res.status(400).json({ error: 'slug and enabled are required' });
  }
  await prisma.$executeRaw`
    INSERT INTO "ObservanceSetting" ("slug", "enabled") VALUES (${slug}, ${enabled})
    ON CONFLICT ("slug") DO UPDATE SET "enabled" = EXCLUDED."enabled", "updatedAt" = CURRENT_TIMESTAMP`;
  res.json({ slug, enabled });
}));

module.exports = router;
