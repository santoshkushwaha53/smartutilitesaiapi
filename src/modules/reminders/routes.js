const express = require("express");
const crypto = require("crypto");
const prisma = require("../../lib/prisma");
const { sendConfirmation, esc } = require("./service");

const router = express.Router();
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;
const hits = new Map(); // ip -> [timestamps], crude abuse limiter

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 3600000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 10;
}

const page = (msg) =>
  `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font-family:Arial,sans-serif;text-align:center;padding:48px 16px;color:#142f4a"><h2>${esc(msg)}</h2><p><a href="https://indiapublicholidays.com">Back to IndiaPublicHolidays.com</a></p></body>`;

router.post("/subscribe", async (req, res) => {
  if (limited(req.ip)) return res.status(429).json({ message: "Too many requests" });
  const email = String(req.body?.email || "").trim().toLowerCase();
  const stateCode = String(req.body?.stateCode || "ALL").trim().toUpperCase().slice(0, 3);
  if (!EMAIL_RE.test(email)) return res.status(400).json({ message: "Enter a valid email" });
  try {
    let sub = await prisma.reminderSubscriber.findUnique({ where: { email } });
    if (sub) {
      sub = await prisma.reminderSubscriber.update({
        where: { email },
        data: { stateCode, weekly: req.body?.weekly !== false, longWeekend: req.body?.longWeekend !== false },
      });
    } else {
      sub = await prisma.reminderSubscriber.create({
        data: { email, stateCode, weekly: req.body?.weekly !== false, longWeekend: req.body?.longWeekend !== false, token: crypto.randomBytes(24).toString("hex") },
      });
    }
    if (!sub.confirmed) await sendConfirmation(sub);
    // Same reply either way so emails can't be probed.
    res.json({ ok: true, message: "Check your inbox to confirm." });
  } catch (e) {
    console.error("[reminders] subscribe failed", e.message);
    res.status(500).json({ message: "Could not subscribe right now" });
  }
});

router.get("/confirm", async (req, res) => {
  const r = await prisma.reminderSubscriber.updateMany({ where: { token: String(req.query.token || "") }, data: { confirmed: true } });
  res.type("html").send(page(r.count ? "You're subscribed. See you before the next long weekend." : "This link is not valid."));
});

router.get("/unsubscribe", async (req, res) => {
  await prisma.reminderSubscriber.deleteMany({ where: { token: String(req.query.token || "") } });
  res.type("html").send(page("You're unsubscribed."));
});

module.exports = router;
