const prisma = require("../../lib/prisma");
const { sendEmail } = require("./email");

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

function layout(title, body, token) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#142f4a">
<h2 style="margin:0 0 12px">${esc(title)}</h2>${body}
<p style="margin-top:24px"><a href="${SITE}/smart-leave-planner" style="background:#e8742a;color:#fff;padding:10px 16px;border-radius:999px;text-decoration:none;font-weight:bold">Plan your leave</a></p>
<hr style="border:none;border-top:1px solid #ddd;margin:24px 0"/>
<p style="font-size:12px;color:#666">You get this because you subscribed on indiapublicholidays.com. <a href="${SITE}/api/reminders/unsubscribe?token=${token}">Unsubscribe</a></p></div>`;
}

async function sendConfirmation(sub) {
  const link = `${SITE}/api/reminders/confirm?token=${sub.token}`;
  return sendEmail({
    to: sub.email,
    subject: "Confirm your holiday reminders",
    html: layout("Confirm your email", `<p>Tap to confirm and start getting holiday reminders for ${esc(sub.stateCode)}.</p><p><a href="${link}">Confirm my email</a></p>`, sub.token),
  });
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
          sendEmail({
            to: sub.email,
            subject: `Long weekend next week: ${h.title}`,
            html: layout(`${h.title}: ${lw.days}-day long weekend`, `<p>${esc(nice(lw.start))} to ${esc(nice(lw.end))}. ${esc(h.title)} falls on ${esc(nice(h.date))}.</p><p>Want more days off? Add a day of leave and stretch it.</p>`, sub.token),
          }))) ? 1 : 0;
      }
    }
    if (sub.weekly && isMonday) {
      const list = await holidaysBetween(today, addDays(today, 14), sub.stateCode);
      if (list.length) {
        sent += (await once(sub, `weekly:${today}`, () =>
          sendEmail({
            to: sub.email,
            subject: `Holidays in the next 2 weeks (${list.length})`,
            html: layout("Coming up", `<ul>${list.map((h) => `<li><b>${esc(h.title)}</b>, ${esc(nice(h.date))}</li>`).join("")}</ul>`, sub.token),
          }))) ? 1 : 0;
      }
    }
  }
  return { subscribers: subs.length, sent };
}

module.exports = { sendConfirmation, runDaily, esc };
