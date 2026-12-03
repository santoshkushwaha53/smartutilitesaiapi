'use strict';
/** One call that powers the admin dashboard. Pure helpers are exported for tests. */
const getPrisma = () => require('../../lib/prisma'); // lazy: pure helpers stay testable without a database
const { dayOf } = require('./track');

const IPH = 'indiapublicholidays';
const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const range = (end, n) => Array.from({ length: n }, (_, i) => addDays(end, i - (n - 1)));
const isEmptyJson = (v) => { const s = String(v ?? '').trim(); return !s || s === '[]' || s === '{}' || s === 'null'; };
const blank = (v) => !String(v ?? '').trim();

/** Festivals repeat on a fixed month/day in master data; list those in the next `withinDays`, with what is missing. */
function upcomingFestivals(festivals, today, withinDays = 60) {
  const [y, m, d] = today.split('-').map(Number);
  const t0 = Date.UTC(y, m - 1, d);
  const out = [];
  for (const f of festivals) {
    if (!f.month || !f.day) continue;
    let when = Date.UTC(y, f.month - 1, f.day);
    if (when < t0) when = Date.UTC(y + 1, f.month - 1, f.day);
    const daysAway = Math.round((when - t0) / 86400000);
    if (daysAway > withinDays) continue;
    const missing = [];
    if (blank(f.seoTitle)) missing.push('SEO title');
    if (blank(f.seoDescription)) missing.push('SEO description');
    if (blank(f.shortDesc) && blank(f.description)) missing.push('description');
    if (!f.heroImage && isEmptyJson(f.images)) missing.push('image');
    if (isEmptyJson(f.wishes)) missing.push('wishes');
    out.push({ id: f.id, name: f.name, date: new Date(when).toISOString().slice(0, 10), daysAway, missing, needsUpdate: missing.length > 0 });
  }
  return out.sort((a, b) => a.daysAway - b.daysAway);
}

/** Turn raw counts into a ranked list of problems plus a 0-100 health score. */
function buildHealth(c) {
  const issues = [];
  const add = (severity, area, message, link) => issues.push({ severity, area, message, link });
  if (c.extractFailed) add('high', 'Data', `${c.extractFailed} extract draft(s) failed to fetch or parse`, '/admin/holiday-extract');
  if (c.extractInvalid) add('high', 'Data', `${c.extractInvalid} extract draft(s) have validation errors`, '/admin/holiday-extract');
  if (c.visitsDropPct != null && c.visitsDropPct >= 40) add('high', 'Traffic', `Visits are down ${c.visitsDropPct}% versus the previous 7 days`, '/admin/dashboard');
  if (c.candidatesStale) add('medium', 'Data', `${c.candidatesStale} holiday suggestion(s) waiting more than 7 days for approval`, '/admin/holiday-sources');
  if (c.articlesNoSeo) add('medium', 'SEO', `${c.articlesNoSeo} published article(s) have no SEO title or description`, '/admin/content/posts');
  if (c.pagesNoMeta) add('medium', 'SEO', `${c.pagesNoMeta} active page(s) have no title or description`, '/admin/seo-manager');
  if (c.festivalsNoSeo) add('medium', 'SEO', `${c.festivalsNoSeo} active festival(s) have no SEO title or description`, '/admin/master-data/festivals');
  if (c.festivalsSoonIncomplete) add('medium', 'Festivals', `${c.festivalsSoonIncomplete} festival(s) in the next 30 days are missing content`, '/admin/master-data/festivals');
  if (c.articlesNoImage) add('low', 'Content', `${c.articlesNoImage} published article(s) have no featured image`, '/admin/content/posts');
  if (c.daysSincePost != null && c.daysSincePost > 14) add('low', 'Content', `No article published in ${c.daysSincePost} days`, '/admin/content/posts');
  if (c.unconfirmedPct != null && c.unconfirmedPct > 50 && c.subscribers >= 10) add('low', 'Subscribers', `${c.unconfirmedPct}% of subscribers never confirmed their email`, '/admin/dashboard');
  if (!c.trackingDays) add('low', 'Traffic', 'Visit tracking has no data yet (starts counting after this release is live)', '/admin/dashboard');
  const w = { high: 12, medium: 5, low: 2 };
  const score = Math.max(0, 100 - issues.reduce((s, i) => s + w[i.severity], 0));
  const order = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => order[a.severity] - order[b.severity]);
  return { score, issues };
}

const sum = (rows, k) => rows.reduce((s, r) => s + Number(r[k] || 0), 0);

async function buildDashboard({ now = new Date() } = {}) {
  const prisma = getPrisma();
  const today = dayOf(now);
  const since30 = addDays(today, -29);
  const [dayRows, pathRows] = await Promise.all([
    prisma.$queryRaw`SELECT "day", "views", "uniques" FROM "SiteDay" WHERE "day" >= ${since30} ORDER BY "day"`,
    prisma.$queryRaw`SELECT "path", SUM("views")::int AS "views" FROM "SitePathDay" WHERE "day" >= ${addDays(today, -6)} GROUP BY "path" ORDER BY 2 DESC LIMIT 10`,
  ]);
  const first = await prisma.$queryRaw`SELECT MIN("day") AS "d" FROM "SiteDay"`;
  const byDay = new Map(dayRows.map((r) => [r.day, r]));
  const series = range(today, 30).map((day) => ({ day, views: Number(byDay.get(day)?.views || 0), uniques: Number(byDay.get(day)?.uniques || 0) }));
  const last7 = series.slice(-7), prev7 = series.slice(-14, -7);
  const v7 = sum(last7, 'views'), p7 = sum(prev7, 'views');
  const visits = {
    today: series[29].views, yesterday: series[28].views, uniquesToday: series[29].uniques,
    last7: v7, prev7: p7, last30: sum(series, 'views'), uniques7: sum(last7, 'uniques'),
    changePct: p7 > 0 ? Math.round(((v7 - p7) / p7) * 100) : null,
    series, topPages: pathRows.map((r) => ({ path: r.path, views: Number(r.views) })),
    trackingSince: first?.[0]?.d || null, trackingDays: dayRows.length,
  };

  const d30 = new Date(now.getTime() - 30 * 86400000), d7 = new Date(now.getTime() - 7 * 86400000), d14ago = new Date(now.getTime() - 14 * 86400000);
  const [subTotal, subConfirmed, subNew7, subNew30, subRecent, subByState] = await Promise.all([
    prisma.reminderSubscriber.count(), prisma.reminderSubscriber.count({ where: { confirmed: true } }),
    prisma.reminderSubscriber.count({ where: { createdAt: { gte: d7 } } }), prisma.reminderSubscriber.count({ where: { createdAt: { gte: d30 } } }),
    prisma.reminderSubscriber.findMany({ where: { createdAt: { gte: d14ago } }, select: { createdAt: true } }),
    prisma.reminderSubscriber.groupBy({ by: ['stateCode'], _count: { _all: true }, orderBy: { _count: { stateCode: 'desc' } }, take: 6 }),
  ]);
  const subSeries = range(today, 14).map((day) => ({ day, count: subRecent.filter((s) => dayOf(s.createdAt) === day).length }));
  const subscribers = { total: subTotal, confirmed: subConfirmed, unconfirmed: subTotal - subConfirmed, new7: subNew7, new30: subNew30, today: subSeries[13].count, series: subSeries, byState: subByState.map((r) => ({ state: r.stateCode, count: r._count._all })) };

  const posts = await prisma.blogPost.findMany({ where: { siteId: IPH }, select: { id: true, slug: true, title: true, status: true, published: true, publishedAt: true, seoTitle: true, seoDescription: true, featuredImage: true, thumbnailImage: true }, orderBy: { publishedAt: 'desc' } });
  const live = posts.filter((p) => p.status === 'published' && p.published);
  const cut30 = addDays(today, -30);
  const lastPub = live[0]?.publishedAt ? String(live[0].publishedAt).slice(0, 10) : null;
  const articles = {
    total: posts.length, published: live.length,
    draft: posts.filter((p) => p.status === 'draft').length, scheduled: posts.filter((p) => p.status === 'scheduled').length, archived: posts.filter((p) => p.status === 'archived').length,
    last30: live.filter((p) => String(p.publishedAt).slice(0, 10) >= cut30).length, lastPublished: lastPub,
    daysSincePost: lastPub ? Math.round((Date.parse(today) - Date.parse(lastPub)) / 86400000) : null,
    recent: posts.slice(0, 5).map((p) => ({ title: p.title, status: p.status, date: String(p.publishedAt).slice(0, 10), slug: p.slug })),
  };

  const [candidates, staleCandidates, extracts] = await Promise.all([
    prisma.holidayCandidate.count({ where: { status: 'pending' } }),
    prisma.holidayCandidate.count({ where: { status: 'pending', createdAt: { lt: d7 } } }),
    prisma.holidayExtract.findMany({ select: { targetKey: true, year: true, status: true, valid: true, errorCount: true, rowCount: true, updatedAt: true }, orderBy: { updatedAt: 'desc' } }),
  ]);
  const ok = extracts.filter((e) => e.status === 'ok' && e.rowCount > 0);
  const approvals = {
    suggestionsPending: candidates, suggestionsStale: staleCandidates,
    extractDrafts: ok.length, extractValid: ok.filter((e) => e.valid).length, extractInvalid: ok.filter((e) => !e.valid).length,
    extractFailed: extracts.filter((e) => e.status !== 'ok' || e.rowCount === 0).length,
    latest: ok.slice(0, 6).map((e) => ({ key: e.targetKey, year: e.year, rows: e.rowCount, valid: e.valid, updatedAt: e.updatedAt })),
  };

  const [festivalRows, pages] = await Promise.all([
    prisma.festival.findMany({ where: { isActive: true }, select: { id: true, name: true, month: true, day: true, seoTitle: true, seoDescription: true, shortDesc: true, description: true, heroImage: true, images: true, wishes: true } }),
    prisma.seoPage.findMany({ where: { isActive: true }, select: { title: true, description: true } }),
  ]);
  const upcoming = upcomingFestivals(festivalRows, today, 60);
  const festivals = { total: festivalRows.length, upcoming: upcoming.slice(0, 8), needUpdate: upcoming.filter((f) => f.needsUpdate).length };

  const health = buildHealth({
    extractFailed: approvals.extractFailed, extractInvalid: approvals.extractInvalid, candidatesStale: staleCandidates,
    visitsDropPct: visits.changePct != null && visits.changePct < 0 ? -visits.changePct : null,
    articlesNoSeo: live.filter((p) => blank(p.seoTitle) || blank(p.seoDescription)).length,
    articlesNoImage: live.filter((p) => !p.featuredImage && !p.thumbnailImage).length,
    pagesNoMeta: pages.filter((p) => blank(p.title) || blank(p.description)).length,
    festivalsNoSeo: festivalRows.filter((f) => blank(f.seoTitle) || blank(f.seoDescription)).length,
    festivalsSoonIncomplete: upcoming.filter((f) => f.daysAway <= 30 && f.needsUpdate).length,
    daysSincePost: articles.daysSincePost, subscribers: subTotal, unconfirmedPct: subTotal ? Math.round(((subTotal - subConfirmed) / subTotal) * 100) : null,
    trackingDays: visits.trackingDays,
  });

  return { generatedAt: now.toISOString(), today, visits, subscribers, articles, approvals, festivals, health };
}

module.exports = { buildDashboard, upcomingFestivals, buildHealth };
