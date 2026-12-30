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

const { cleanContent } = require('./content');

// GET /api/observances/content/:slug  (public: published text by language)
router.get('/content/:slug', wrap(async (req, res) => {
  const rows = await prisma.$queryRaw`SELECT "lang", "data" FROM "ObservanceContent" WHERE "slug" = ${req.params.slug} AND "status" = 'published'`;
  res.set('Cache-Control', 'no-cache');
  res.json({ content: Object.fromEntries(rows.map((r) => [r.lang, r.data])) });
}));

// GET /api/observances/content-index  (admin: which days have saved text)
router.get('/content-index', auth, wrap(async (_req, res) => {
  res.json({ rows: await prisma.$queryRaw`SELECT "slug", "lang", "status" FROM "ObservanceContent"` });
}));

// GET /api/observances/content/:slug/all  (admin: drafts included)
router.get('/content/:slug/all', auth, wrap(async (req, res) => {
  res.json({ rows: await prisma.$queryRaw`SELECT "lang", "status", "data" FROM "ObservanceContent" WHERE "slug" = ${req.params.slug}` });
}));

// PUT /api/observances/content { slug, lang, status, data }  (admin)
router.put('/content', auth, wrap(async (req, res) => {
  const { error, slug, lang, status, data } = cleanContent(req.body);
  if (error) return res.status(400).json({ error });
  const json = JSON.stringify(data);
  await prisma.$executeRaw`
    INSERT INTO "ObservanceContent" ("slug", "lang", "status", "data") VALUES (${slug}, ${lang}, ${status}, ${json}::jsonb)
    ON CONFLICT ("slug", "lang") DO UPDATE SET "status" = EXCLUDED."status", "data" = EXCLUDED."data", "updatedAt" = CURRENT_TIMESTAMP`;
  res.json({ slug, lang, status });
}));

// DELETE /api/observances/content/:slug/:lang  (admin: back to the built-in text)
router.delete('/content/:slug/:lang', auth, wrap(async (req, res) => {
  await prisma.$executeRaw`DELETE FROM "ObservanceContent" WHERE "slug" = ${req.params.slug} AND "lang" = ${req.params.lang}`;
  res.json({ ok: true });
}));

module.exports = router;
