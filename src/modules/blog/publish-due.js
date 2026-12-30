'use strict';
/**
 * Publishes "scheduled" blog posts once their date arrives (India time).
 * Runs when the blog is read, so it needs no timer and still works after the server has been asleep.
 */
const SITES = ['indiapublicholidays'];

function indiaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function createPublisher(prisma, { everyMs = 60000, log = console } = {}) {
  let lastRun = 0;
  return async function publishDue(now = new Date()) {
    if (now.getTime() - lastRun < everyMs) return 0;
    lastRun = now.getTime();
    try {
      const { count } = await prisma.blogPost.updateMany({
        where: { siteId: { in: SITES }, status: 'scheduled', publishedAt: { lte: indiaToday(now) } },
        data: { status: 'published', published: true },
      });
      return count;
    } catch (e) {
      log.error('[blog] could not publish scheduled posts:', e.message);
      lastRun = 0;
      return 0;
    }
  };
}

module.exports = { createPublisher, indiaToday };
