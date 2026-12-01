// Email templates: table layout + inline CSS (works in Gmail, Outlook, Apple Mail, dark mode safe).
const SITE = (process.env.SITE_URL || "https://indiapublicholidays.com").replace(/\/$/, "");
const NAVY = "#0f2a44";
const SAFFRON = "#e8742a";
const GREEN = "#138808";
const INK = "#1d2b3a";
const MUTED = "#5b6b7c";
const LINE = "#e6ebf0";
const BG = "#f3f6f9";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function button(href, label, color = SAFFRON) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${color}" style="border-radius:999px">
<a href="${href}" style="display:inline-block;padding:14px 28px;font:700 16px ${FONT};color:#ffffff;text-decoration:none;border-radius:999px">${esc(label)}</a></td></tr></table>`;
}

function shell({ preheader, heading, bodyHtml, token, footNote }) {
  const unsub = `${SITE}/api/reminders/unsubscribe?token=${token}`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:${BG};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">${esc(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${BG}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid ${LINE}">
<tr><td style="height:5px;line-height:5px;font-size:0;background:${SAFFRON}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td width="34%" height="5" bgcolor="${SAFFRON}" style="font-size:0;line-height:0">&nbsp;</td><td width="33%" height="5" bgcolor="#ffffff" style="font-size:0;line-height:0">&nbsp;</td><td width="33%" height="5" bgcolor="${GREEN}" style="font-size:0;line-height:0">&nbsp;</td></tr></table></td></tr>
<tr><td bgcolor="${NAVY}" style="padding:22px 32px">
<a href="${SITE}" style="font:800 20px ${FONT};color:#ffffff;text-decoration:none;letter-spacing:.2px">IndiaPublicHolidays<span style="color:${SAFFRON}">.com</span></a></td></tr>
<tr><td style="padding:32px 32px 8px;font-family:${FONT};color:${INK}">
<h1 style="margin:0 0 16px;font:800 26px/1.25 ${FONT};color:${NAVY}">${esc(heading)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:8px 32px 32px"><hr style="border:none;border-top:1px solid ${LINE};margin:8px 0 20px">
<p style="margin:0 0 8px;font:13px/1.6 ${FONT};color:${MUTED}">${esc(footNote || "You are receiving this because you subscribed to holiday reminders.")}</p>
<p style="margin:0;font:13px/1.6 ${FONT};color:${MUTED}"><a href="${unsub}" style="color:${MUTED};text-decoration:underline">Unsubscribe</a> &nbsp;·&nbsp; <a href="${SITE}/about" style="color:${MUTED}">About</a> &nbsp;·&nbsp; <a href="${SITE}/privacy-policy" style="color:${MUTED}">Privacy</a></p>
<p style="margin:12px 0 0;font:12px/1.5 ${FONT};color:#8a97a5">Dates follow official government gazettes. Spot a mistake? <a href="${SITE}/contact" style="color:#8a97a5">Tell us</a>.</p></td></tr>
</table></td></tr></table></body></html>`;
}

const p = (t) => `<p style="margin:0 0 16px;font:16px/1.65 ${FONT};color:${INK}">${t}</p>`;

function confirmation({ stateLabel, confirmUrl, token }) {
  const body = p(`Thanks for signing up. Tap the button to confirm your email and start getting reminders${stateLabel ? ` for <b>${esc(stateLabel)}</b>` : ""}.`) +
    `<div style="margin:24px 0">${button(confirmUrl, "Confirm my email")}</div>` +
    p(`<span style="color:${MUTED}">Here is what you will get:</span>`) +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px">
<tr><td style="padding:6px 12px 6px 0;font:16px ${FONT};color:${SAFFRON}">●</td><td style="font:16px/1.5 ${FONT};color:${INK}">A heads-up a week before every long weekend</td></tr>
<tr><td style="padding:6px 12px 6px 0;font:16px ${FONT};color:${SAFFRON}">●</td><td style="font:16px/1.5 ${FONT};color:${INK}">A Monday digest of the next two weeks of holidays</td></tr>
<tr><td style="padding:6px 12px 6px 0;font:16px ${FONT};color:${SAFFRON}">●</td><td style="font:16px/1.5 ${FONT};color:${INK}">No spam. One tap to unsubscribe, any time</td></tr></table>`;
  return {
    subject: "Confirm your holiday reminders",
    html: shell({ preheader: "One tap to confirm and you're set.", heading: "Confirm your email", bodyHtml: body, token, footNote: "If you didn't sign up, ignore this email and nothing will happen." }),
    text: `Confirm your email to start getting holiday reminders${stateLabel ? ` for ${stateLabel}` : ""}:\n${confirmUrl}\n\nIf you didn't sign up, ignore this email.`,
  };
}

function longWeekend({ title, startNice, endNice, holidayNice, days, stateLabel, token }) {
  const body = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px"><tr>
<td bgcolor="#fff4ec" style="border:1px solid #f7d6bd;border-radius:14px;padding:22px 24px">
<div style="font:700 12px ${FONT};letter-spacing:1.2px;color:${SAFFRON};text-transform:uppercase">${days}-day long weekend</div>
<div style="font:800 24px/1.3 ${FONT};color:${NAVY};margin:6px 0 4px">${esc(startNice)}<br>to ${esc(endNice)}</div>
<div style="font:15px/1.5 ${FONT};color:${MUTED}">${esc(title)} falls on ${esc(holidayNice)}${stateLabel ? ` · ${esc(stateLabel)}` : ""}</div></td></tr></table>` +
    p("It is about a week away, which is plenty of time to book travel before prices climb.") +
    p("Want more time off? Add a single leave day next to it and our planner shows the best stretch.") +
    `<div style="margin:24px 0">${button(`${SITE}/smart-leave-planner`, "Plan my leave")}</div>`;
  return {
    subject: `${days}-day long weekend next week: ${title}`,
    html: shell({ preheader: `${startNice} to ${endNice}. Time to plan.`, heading: `${title}: a long weekend is coming`, bodyHtml: body, token }),
    text: `${days}-day long weekend: ${startNice} to ${endNice}.\n${title} falls on ${holidayNice}.\n\nPlan your leave: ${SITE}/smart-leave-planner`,
  };
}

function weekly({ items, stateLabel, token }) {
  const rows = items.map((h) => `<tr><td style="padding:14px 0;border-bottom:1px solid ${LINE}">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%"><tr>
<td width="64" valign="top"><div style="width:56px;text-align:center;background:${NAVY};border-radius:10px;padding:8px 0"><div style="font:700 11px ${FONT};color:${SAFFRON};letter-spacing:1px">${esc(h.mon)}</div><div style="font:800 22px ${FONT};color:#ffffff">${esc(h.day)}</div></div></td>
<td valign="top" style="padding-left:12px"><div style="font:700 16px/1.4 ${FONT};color:${NAVY}">${esc(h.title)}</div><div style="font:14px/1.5 ${FONT};color:${MUTED}">${esc(h.weekday)}${h.longWeekend ? ` · <b style="color:${GREEN}">long weekend</b>` : ""}</div></td></tr></table></td></tr>`).join("");
  const body = p(`Here is what is coming up${stateLabel ? ` in <b>${esc(stateLabel)}</b>` : ""} over the next two weeks.`) +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px">${rows}</table>` +
    `<div style="margin:8px 0 24px">${button(`${SITE}/smart-leave-planner`, "Plan my leave")}</div>`;
  return {
    subject: `${items.length} holiday${items.length > 1 ? "s" : ""} in the next 2 weeks`,
    html: shell({ preheader: `Next up: ${items[0].title}, ${items[0].weekday} ${items[0].day} ${items[0].mon}.`, heading: "Your holidays this fortnight", bodyHtml: body, token }),
    text: items.map((h) => `- ${h.title}: ${h.weekday} ${h.day} ${h.mon}${h.longWeekend ? " (long weekend)" : ""}`).join("\n") + `\n\nPlan your leave: ${SITE}/smart-leave-planner`,
  };
}


const safeUrl = (u) => (/^https?:\/\//i.test(String(u || "")) ? String(u) : "");
const h = (t) => `<h2 style="margin:24px 0 10px;font:800 20px/1.3 ${FONT};color:${NAVY}">${esc(t)}</h2>`;

/** Render a few BlogPost.sections blocks as email-safe HTML + plain text. */
function blocksToEmail(sections, max) {
  const out = []; const txt = [];
  for (const b of Array.isArray(sections) ? sections : []) {
    if (out.length >= max || !b || typeof b !== "object") continue;
    if (b.type === "heading" && b.text) { out.push(h(b.text)); txt.push(`\n${b.text}`); }
    else if (b.type === "paragraph" && b.text) { out.push(p(esc(b.text))); txt.push(b.text); }
    else if (b.type === "list" && Array.isArray(b.items)) {
      out.push(`<ul style="margin:0 0 16px;padding-left:22px">${b.items.map((i) => `<li style="font:16px/1.6 ${FONT};color:${INK};margin-bottom:6px">${esc(i)}</li>`).join("")}</ul>`);
      txt.push(b.items.map((i) => `- ${i}`).join("\n"));
    } else if (b.type === "quote" && b.text) {
      out.push(`<blockquote style="margin:0 0 16px;padding:4px 0 4px 16px;border-left:4px solid ${SAFFRON};font:italic 16px/1.6 ${FONT};color:${INK}">${esc(b.text)}${b.cite ? `<br><span style="font:13px ${FONT};color:${MUTED}">${esc(b.cite)}</span>` : ""}</blockquote>`);
      txt.push(`"${b.text}"`);
    } else if (b.type === "callout" && b.text) {
      out.push(`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px"><tr><td bgcolor="#fff4ec" style="border:1px solid #f7d6bd;border-radius:12px;padding:16px 18px;font:15px/1.6 ${FONT};color:${INK}">${b.title ? `<b>${esc(b.title)}</b><br>` : ""}${esc(b.text)}</td></tr></table>`);
      txt.push(`${b.title ? b.title + ": " : ""}${b.text}`);
    } else if (b.type === "image" && safeUrl(b.src)) {
      out.push(`<img src="${esc(safeUrl(b.src))}" alt="${esc(b.alt || "")}" width="536" style="display:block;width:100%;max-width:536px;height:auto;border-radius:12px;margin:0 0 16px">`);
    }
  }
  return { html: out.join(""), text: txt.join("\n\n") };
}

/** An admin-written blog post as an email: cover, summary, first blocks, "read more" button. */
function blogPost({ post, postUrl, token, stateLabel, isTest }) {
  const cover = safeUrl(post.featuredImage) || safeUrl(post.thumbnailImage);
  const summary = post.quickSummary || post.subtitle || "";
  const { html: blocks, text: blocksText } = blocksToEmail(post.sections, 7);
  const body =
    (cover ? `<img src="${esc(cover)}" alt="" width="536" style="display:block;width:100%;max-width:536px;height:auto;border-radius:12px;margin:0 0 20px">` : "") +
    (summary ? p(`<span style="font-size:18px;color:${MUTED}">${esc(summary)}</span>`) : "") +
    blocks +
    `<div style="margin:24px 0 8px">${button(postUrl, "Read the full guide")}</div>`;
  return {
    subject: `${isTest ? "[TEST] " : ""}${post.title}`,
    html: shell({
      preheader: summary || post.title,
      heading: post.title,
      bodyHtml: body,
      token,
      footNote: stateLabel ? `You are receiving this guide because you subscribed to updates for ${stateLabel}.` : "You are receiving this because you subscribed to updates from IndiaPublicHolidays.com.",
    }),
    text: `${post.title}\n\n${summary}\n\n${blocksText}\n\nRead the full guide: ${postUrl}`,
  };
}

module.exports = { confirmation, longWeekend, weekly, blogPost };
