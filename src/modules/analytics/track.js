'use strict';
/**
 * Public, cookieless page-view counter.
 * Stores only per-day totals, per-path totals and a salted per-day visitor hash (pruned after 2 days).
 * Raw SQL on purpose: the tables come from scripts/sql/add-site-analytics.sql (no Prisma models needed).
 */
const express = require('express');
const crypto = require('crypto');
const getPrisma = () => require('../../lib/prisma');

const router = express.Router();
const BOT_RE = /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|lighthouse|pingdom|uptime|monitor|curl|wget|python-requests|axios|node-fetch/i;
const SKIP_PREFIX = ['/admin', '/auth', '/api'];
const hits = new Map();

/** IST calendar day (the audience is in India). */
const dayOf = (d = new Date()) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 10);

function cleanPath(p) {
  if (typeof p !== 'string') return null;
  let s = p.split('#')[0].split('?')[0].trim();
  if (!s.startsWith('/') || s.length > 160 || /[\s<>"']/.test(s)) return null;
  if (s.length > 1) s = s.replace(/\/+$/, '');
  if (SKIP_PREFIX.some((x) => s === x || s.startsWith(x + '/'))) return null;
  return s || '/';
}

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 120;
}

async function record({ path, ip, ua, now = new Date(), salt = process.env.TRACK_SALT || process.env.JWT_SECRET || 'iph' }) {
  const prisma = getPrisma();
  const p = cleanPath(path);
  if (!p || BOT_RE.test(ua || '')) return { counted: false };
  const day = dayOf(now);
  const hash = crypto.createHash('sha256').update(`${salt}|${day}|${ip}|${ua}`).digest('hex').slice(0, 20);
  const ins = await prisma.$executeRaw`INSERT INTO "SiteVisitor" ("day","hash") VALUES (${day}, ${hash}) ON CONFLICT DO NOTHING`;
  const isNew = Number(ins) > 0 ? 1 : 0;
  await prisma.$executeRaw`INSERT INTO "SiteDay" ("day","views","uniques") VALUES (${day}, 1, ${isNew})
    ON CONFLICT ("day") DO UPDATE SET "views" = "SiteDay"."views" + 1, "uniques" = "SiteDay"."uniques" + ${isNew}`;
  await prisma.$executeRaw`INSERT INTO "SitePathDay" ("day","path","views") VALUES (${day}, ${p}, 1)
    ON CONFLICT ("day","path") DO UPDATE SET "views" = "SitePathDay"."views" + 1`;
  if (Math.random() < 0.02) {
    const cutoff = dayOf(new Date(now.getTime() - 2 * 86400000));
    await prisma.$executeRaw`DELETE FROM "SiteVisitor" WHERE "day" < ${cutoff}`;
  }
  return { counted: true };
}

// text/plain bodies (sendBeacon) are parsed by the route below, JSON by the global parser.
router.post('/', express.text({ type: 'text/plain', limit: '2kb' }), async (req, res) => {
  try {
    if (limited(req.ip)) return res.status(204).end();
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = {}; } }
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    await record({ path: body?.path, ip: fwd || req.ip, ua: String(req.headers['user-agent'] || '') });
  } catch (e) { /* tracking must never break a page */ }
  res.status(204).end();
});

module.exports = { router, record, cleanPath, dayOf };
