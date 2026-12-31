'use strict';
const crypto = require('crypto');
const express = require('express');
const prisma = require('../../lib/prisma');
const { authMiddleware: auth } = require('../../core/middlewares/auth.middleware');

const { cleanContent, cleanPicture } = require('./content');
const storage = require('./storage');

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

// GET /api/observances/pictures/:slug  (public)
router.get('/pictures/:slug', wrap(async (req, res) => {
  const rows = await prisma.$queryRaw`SELECT "id", "url", "caption", "credit" FROM "ObservancePicture" WHERE "slug" = ${req.params.slug} ORDER BY "createdAt"`;
  res.set('Cache-Control', 'no-cache');
  res.json({ pictures: rows });
}));

// GET /api/observances/picture/:id  (public: pictures saved in the database before R2)
router.get('/picture/:id', wrap(async (req, res) => {
  const [row] = await prisma.$queryRaw`SELECT "mime", "bytes" FROM "ObservancePicture" WHERE "id" = ${req.params.id} AND "bytes" IS NOT NULL`;
  if (!row) return res.status(404).json({ error: 'Not found' });
  res.set({ 'Content-Type': row.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'cross-origin' });
  res.send(Buffer.from(row.bytes));
}));

// POST /api/observances/pictures { slug, dataUrl | url, caption, credit }  (admin)
router.post('/pictures', auth, wrap(async (req, res) => {
  const p = cleanPicture(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  const [{ n }] = await prisma.$queryRaw`SELECT COUNT(*)::int AS n FROM "ObservancePicture" WHERE "slug" = ${p.slug}`;
  // a replacement takes the old picture's place; the old one goes only after the new one is saved
  const [old] = typeof req.body.replaceId === 'string'
    ? await prisma.$queryRaw`SELECT "id", "url" FROM "ObservancePicture" WHERE "id" = ${req.body.replaceId} AND "slug" = ${p.slug}`
    : [];
  if (req.body.replaceId && !old) return res.status(404).json({ error: 'The picture to replace is gone. Reload the page.' });
  if (!old && n >= 6) return res.status(400).json({ error: 'Six pictures at most. Remove one first.' });
  const id = crypto.randomUUID();
  let { url } = p;
  if (p.bytes) {
    const missing = storage.missing();
    if (missing.length) return res.status(503).json({ error: `Picture storage is not set up. Add on Render: ${missing.join(', ')}` });
    try {
      url = await storage.put(p.slug, id, p.mime, p.bytes);
    } catch (e) {
      console.error('observances storage', e.name, e.message);
      return res.status(502).json({ error: storage.explain(e) });
    }
  }
  await prisma.$executeRaw`
    INSERT INTO "ObservancePicture" ("id", "slug", "url", "caption", "credit")
    VALUES (${id}, ${p.slug}, ${url}, ${p.caption}, ${p.credit})`;
  if (old) {
    // copied inside the database, so no time zone conversion can move it
    await prisma.$executeRaw`UPDATE "ObservancePicture" SET "createdAt" = (SELECT "createdAt" FROM "ObservancePicture" WHERE "id" = ${old.id}) WHERE "id" = ${id}`;
    await prisma.$executeRaw`DELETE FROM "ObservancePicture" WHERE "id" = ${old.id}`;
    if (old.url) await storage.remove(old.url).catch((e) => console.error('observances storage', e.message));
  }
  res.json({ id });
}));

// DELETE /api/observances/pictures/:id  (admin)
router.delete('/pictures/:id', auth, wrap(async (req, res) => {
  const [row] = await prisma.$queryRaw`SELECT "url" FROM "ObservancePicture" WHERE "id" = ${req.params.id}`;
  await prisma.$executeRaw`DELETE FROM "ObservancePicture" WHERE "id" = ${req.params.id}`;
  // the page no longer shows it even if the file cannot be removed
  if (row?.url) await storage.remove(row.url).catch((e) => console.error('observances storage', e.message));
  res.json({ ok: true });
}));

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
