const prisma = require("../../lib/prisma");
const { sendEmail } = require("./email");
const tpl = require("./templates");

const SITE = (process.env.SITE_URL || "https://indiapublicholidays.com").replace(/\/$/, "");
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const utc = (iso) => new Date(`${iso}T00:00:00Z`);
const iso = (d) => d.toISOString().slice(0, 10);
const nice = (isoDate) => {
  const d = utc(isoDate);
  return `${DAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};
const addDays = (isoDate, n) => iso(new Date(utc(isoDate).getTime() + n * 86400000));

/** Today's date in India (the audience's calendar), YYYY-MM-DD. */
function todayIST() {
  return iso(new Date(Date.now() + 5.5 * 3600 * 1000));
}

function appliesTo(h, stateCode) {
  let states = [];
  try { states = JSON.parse(h.states || "[]"); } catch { /* ignore */ }
  if (h.type === "national" || states.length === 0 || states.includes("ALL")) return true;
  return stateCode !== "ALL" && states.includes(stateCode);
}

async function holidaysBetween(from, to, stateCode) {
  const rows = await prisma.holiday.findMany({
    where: { date: { gte: from, lte: to }, holidayType: { in: ["gazetted", "restricted"] } },
    orderBy: { date: "asc" },
  });
  const seen = new Set();
  return rows.filter((h) => appliesTo(h, stateCode) && h.holidayType === "gazetted" && !seen.has(h.date + h.title) && seen.add(h.date + h.title));
}

/** Days off if this holiday is bridged with the weekend around it (Fri/Mon only). */
function longWeekendInfo(h) {
  const dow = utc(h.date).getUTCDay();
  if (dow === 5) return { start: h.date, end: addDays(h.date, 2), days: 3 };
  if (dow === 1) return { start: addDays(h.date, -2), end: h.date, days: 3 };
  return null;
}

const SHORT = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
const short = (i) => { const d = utc(i); return `${DAYS[d.getUTCDay()].slice(0, 3)}, ${d.getUTCDate()} ${SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const STATE_NAMES = {"AP": "Andhra Pradesh", "AR": "Arunachal Pradesh", "AS": "Assam", "BR": "Bihar", "CG": "Chhattisgarh", "GA": "Goa", "GJ": "Gujarat", "HR": "Haryana", "HP": "Himachal Pradesh", "JH": "Jharkhand", "KA": "Karnataka", "KL": "Kerala", "MP": "Madhya Pradesh", "MH": "Maharashtra", "MN": "Manipur", "ML": "Meghalaya", "MZ": "Mizoram", "NL": "Nagaland", "OD": "Odisha", "PB": "Punjab", "RJ": "Rajasthan", "SK": "Sikkim", "TN": "Tamil Nadu", "TG": "Telangana", "TR": "Tripura", "UP": "Uttar Pradesh", "UK": "Uttarakhand", "WB": "West Bengal", "AN": "Andaman and Nicobar Islands", "CH": "Chandigarh", "DN": "Dadra and Nagar Haveli and Daman and Diu", "DL": "Delhi (NCT)", "JK": "Jammu and Kashmir", "LA": "Ladakh", "LD": "Lakshadweep", "PY": "Puducherry"};
const stateLabel = (code) => (code && code !== "ALL" ? STATE_NAMES[code] || code : "");

async function sendConfirmation(sub) {
  const m = tpl.confirmation({ stateLabel: stateLabel(sub.stateCode), confirmUrl: `${SITE}/api/reminders/confirm?token=${sub.token}`, token: sub.token });
  return sendEmail({ to: sub.email, subject: m.subject, html: m.html, text: m.text });
}

async function once(sub, key, fn) {
  try {
    await prisma.reminderLog.create({ data: { subscriberId: sub.id, key } });
  } catch {
    return false; // already sent
  }
  try {
    await fn();
    return true;
  } catch (e) {
    await prisma.reminderLog.deleteMany({ where: { subscriberId: sub.id, key } });
    console.error("[reminders] send failed", sub.email, e.message);
    return false;
  }
}

/** Daily: long-weekend heads-up 7 days ahead. Mondays: weekly digest of the next 14 days. */
async function runDaily() {
  const today = todayIST();
  const isMonday = utc(today).getUTCDay() === 1;
  const subs = await prisma.reminderSubscriber.findMany({ where: { confirmed: true } });
  let sent = 0;
  for (const sub of subs) {
    if (sub.longWeekend) {
      const target = addDays(today, 7);
      for (const h of await holidaysBetween(target, target, sub.stateCode)) {
        const lw = longWeekendInfo(h);
        if (!lw) continue;
        sent += (await once(sub, `lw:${h.date}:${h.title}`, () =>
{
            const m = tpl.longWeekend({ title: h.title, startNice: short(lw.start), endNice: short(lw.end), holidayNice: nice(h.date), days: lw.days, stateLabel: stateLabel(sub.stateCode), token: sub.token });
            return sendEmail({ to: sub.email, subject: m.subject, html: m.html, text: m.text });
          })) ? 1 : 0;
      }
    }
    if (sub.weekly && isMonday) {
      const list = await holidaysBetween(today, addDays(today, 14), sub.stateCode);
      if (list.length) {
        sent += (await once(sub, `weekly:${today}`, () =>
{
            const items = list.map((h) => { const d = utc(h.date); return { title: h.title, weekday: DAYS[d.getUTCDay()], day: String(d.getUTCDate()), mon: SHORT[d.getUTCMonth()], longWeekend: !!longWeekendInfo(h) }; });
            const m = tpl.weekly({ items, stateLabel: stateLabel(sub.stateCode), token: sub.token });
            return sendEmail({ to: sub.email, subject: m.subject, html: m.html, text: m.text });
          })) ? 1 : 0;
      }
    }
  }
  return { subscribers: subs.length, sent };
}


const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const postUrl = (post) => `${SITE}/guide/${post.slug}`;

/** Confirmed subscribers who should get this post. audience: "all" | "matching" (post's states + national subscribers). */
async function postAudience(post, audience) {
  const subs = await prisma.reminderSubscriber.findMany({ where: { confirmed: true } });
  const codes = Array.isArray(post.stateCodes) ? post.stateCodes.map((c) => String(c).toUpperCase()) : [];
  const scoped = audience === "matching" && codes.length && !codes.includes("ALL");
  return scoped ? subs.filter((s) => s.stateCode === "ALL" || codes.includes(s.stateCode)) : subs;
}

/** Subscribers who have not yet received this post. */
async function postPending(post, audience) {
  const subs = await postAudience(post, audience);
  const done = await prisma.reminderLog.findMany({ where: { key: `post:${post.id}` }, select: { subscriberId: true } });
  const sentIds = new Set(done.map((d) => d.subscriberId));
  return { total: subs.length, pending: subs.filter((s) => !sentIds.has(s.id)) };
}

function postMail(post, sub, isTest) {
  return tpl.blogPost({ post, postUrl: postUrl(post), token: sub.token, stateLabel: stateLabel(sub.stateCode), isTest });
}

async function sendPostTest(post, email) {
  const m = postMail(post, { token: "test", stateCode: "ALL" }, true);
  return sendEmail({ to: email, subject: m.subject, html: m.html, text: m.text });
}

/** Sends in the background (Resend allows ~2 req/s). Each subscriber gets a post at most once. */
async function sendPostToSubscribers(post, audience) {
  const { pending } = await postPending(post, audience);
  let sent = 0;
  for (const sub of pending) {
    const ok = await once(sub, `post:${post.id}`, () => {
      const m = postMail(post, sub, false);
      return sendEmail({ to: sub.email, subject: m.subject, html: m.html, text: m.text });
    });
    if (ok) sent++;
    await sleep(600);
  }
  console.log(`[reminders] post ${post.id} emailed to ${sent}/${pending.length}`);
  return { sent, attempted: pending.length };
}

module.exports = { sendConfirmation, runDaily, esc, postPending, sendPostTest, sendPostToSubscribers };
