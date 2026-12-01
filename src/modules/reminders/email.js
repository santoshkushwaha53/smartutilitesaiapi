const axios = require("axios");

const FROM = process.env.REMINDER_FROM || "India Public Holidays <onboarding@resend.dev>";

async function sendEmail({ to, subject, html, text }) {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.warn("[reminders] RESEND_API_KEY not set; skipping email to", to);
    return false;
  }
  await axios.post(
    "https://api.resend.com/emails",
    { from: FROM, to: [to], subject, html, text },
    { headers: { Authorization: `Bearer ${key}` }, timeout: 15000 }
  );
  return true;
}

module.exports = { sendEmail };
