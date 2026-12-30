'use strict';
/**
 * Reader star ratings (1 to 5) for published articles.
 * A reader is a random id kept in their browser, so one browser holds one rating per article
 * and can change it. Ids are easy to invent, so one network is also capped per article.
 * Only hashes are stored, never the id or the IP address.
 */
const crypto = require('crypto');

const MAX_PER_NETWORK = 20; // high enough for a shared office or mobile network
const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 60;

const hash = (value) => crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 32);
const round = (n) => Math.round(Number(n) * 10) / 10;

function createRatings(prisma, { now = () => Date.now() } = {}) {
  const recent = new Map(); // network -> times of its latest ratings

  function tooMany(network) {
    const since = now() - WINDOW_MS;
    if (recent.size > 5000) recent.clear();
    const times = (recent.get(network) || []).filter((t) => t > since);
    times.push(now());
    recent.set(network, times);
    return times.length > MAX_PER_WINDOW;
  }

  /** { postId: { average, count } } for the site's published articles that have ratings. */
  async function summary(siteId) {
    const rows = await prisma.$queryRaw`
      SELECT r."postId", AVG(r."stars")::float AS "average", COUNT(*)::int AS "count"
      FROM "BlogRating" r JOIN "BlogPost" p ON p."id" = r."postId"
      WHERE p."siteId" = ${siteId} AND p."status" = 'published' AND p."published" = true
      GROUP BY r."postId"`;
    return Object.fromEntries(rows.map((r) => [r.postId, { average: round(r.average), count: r.count }]));
  }

  async function rate({ postId, voterId, ip, stars }) {
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) return { status: 400, error: 'Stars must be 1 to 5' };
    if (typeof voterId !== 'string' || !/^[\w-]{16,64}$/.test(voterId)) return { status: 400, error: 'Missing reader id' };
    const network = hash(`network:${ip}`);
    if (tooMany(network)) return { status: 429, error: 'Too many ratings. Please try again later.' };
    const post = await prisma.blogPost.findFirst({ where: { id: postId, published: true, status: 'published' }, select: { id: true } });
    if (!post) return { status: 404, error: 'Article not found' };
    const voter = hash(`voter:${voterId}`);
    const others = await prisma.$queryRaw`
      SELECT COUNT(*)::int AS "count" FROM "BlogRating"
      WHERE "postId" = ${postId} AND "network" = ${network} AND "voter" <> ${voter}`;
    if (others[0].count >= MAX_PER_NETWORK) return { status: 429, error: 'Too many ratings from this network for this article.' };
    await prisma.$executeRaw`
      INSERT INTO "BlogRating" ("postId", "voter", "network", "stars") VALUES (${postId}, ${voter}, ${network}, ${stars})
      ON CONFLICT ("postId", "voter") DO UPDATE SET "stars" = EXCLUDED."stars", "network" = EXCLUDED."network"`;
    const [row] = await prisma.$queryRaw`
      SELECT AVG("stars")::float AS "average", COUNT(*)::int AS "count" FROM "BlogRating" WHERE "postId" = ${postId}`;
    return { status: 200, rating: { average: round(row.average), count: row.count } };
  }

  return { summary, rate };
}

module.exports = { createRatings, MAX_PER_NETWORK, MAX_PER_WINDOW };
