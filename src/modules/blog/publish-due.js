'use strict';
/**
 * Publishes "scheduled" blog posts once their date, or date and time, arrives (India time).
 * Runs when the blog is read, so it needs no timer and still works after the server has been asleep.
 */
const SITES = ['indiapublicholidays'];

function indiaToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "YYYY-MM-DDTHH:mm" in India, so a post can also be scheduled for a time of day. */
function indiaNow(now = new Date()) {
  const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
  return `${indiaToday(now)}T${time}`;
}

function createPublisher(prisma, { everyMs = 60000, log = console } = {}) {
  let lastRun = 0;
  return async function publishDue(now = new Date()) {
    if (now.getTime() - lastRun < everyMs) return 0;
    lastRun = now.getTime();
    try {
      const { count } = await prisma.blogPost.updateMany({
        where: { siteId: { in: SITES }, status: 'scheduled', publishedAt: { lte: indiaNow(now) } },
        data: { status: 'published', published: true },
      });
      // The website shows publishedAt as it is, so drop the time once the post is live.
      const timed = await prisma.blogPost.findMany({
        where: { siteId: { in: SITES }, status: 'published', publishedAt: { contains: 'T' } },
        select: { id: true, publishedAt: true },
      });
      for (const p of timed) {
        await prisma.blogPost.update({ where: { id: p.id }, data: { publishedAt: p.publishedAt.slice(0, 10) } });
      }
      return count;
    } catch (e) {
      log.error('[blog] could not publish scheduled posts:', e.message);
      lastRun = 0;
      return 0;
    }
  };
}

module.exports = { createPublisher, indiaToday, indiaNow };
