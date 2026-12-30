'use strict';
const LANGS = ['en', 'hi', 'ta', 'te', 'kn', 'ml', 'mr', 'bn', 'gu', 'pa', 'or', 'as', 'ur'];

const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const list = (v, count, max) => (Array.isArray(v) ? v.map((x) => text(x, max)).filter(Boolean).slice(0, count) : []);

/** Checks and trims what the admin saves for one day in one language. */
function cleanContent(body) {
  const { slug, lang, status, data } = body || {};
  if (typeof slug !== 'string' || !/^[a-z0-9-]{3,60}$/.test(slug)) return { error: 'slug is not valid' };
  if (!LANGS.includes(lang)) return { error: 'language is not supported' };
  if (status !== 'draft' && status !== 'published') return { error: 'status must be draft or published' };
  const d = data && typeof data === 'object' ? data : {};
  const clean = {
    name: text(d.name, 120), hook: text(d.hook, 220), story: list(d.story, 8, 1500), why: text(d.why, 900), fact: text(d.fact, 500),
    ideas: list(d.ideas, 8, 200), wishes: list(d.wishes, 8, 300),
  };
  clean.timeline = (Array.isArray(d.timeline) ? d.timeline : []).map((x) => ({ year: text(x?.year, 12), text: text(x?.text, 240) })).filter((x) => x.text).slice(0, 8);
  const options = list(d.quiz?.options, 4, 120);
  if (text(d.quiz?.q, 240) && options.length > 1) clean.quiz = { q: text(d.quiz.q, 240), options };
  const sourceUrl = text(d.sourceUrl, 400);
  if (sourceUrl && !/^https:\/\/\S+$/.test(sourceUrl)) return { error: 'the source link must start with https://' };
  if (sourceUrl) Object.assign(clean, { sourceUrl, sourceLabel: text(d.sourceLabel, 120) });
  if (status === 'published' && (!clean.name || !clean.story.length)) return { error: 'a name and a story are needed before publishing' };
  return { slug, lang, status, data: clean };
}

const KINDS = [
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/png', (b) => b.length > 8 && b.readUInt32BE(0) === 0x89504e47],
  ['image/webp', (b) => b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP'],
];

/** A picture is either uploaded (checked by its first bytes) or a https link. */
function cleanPicture(body) {
  const { slug, dataUrl, url, caption, credit } = body || {};
  if (typeof slug !== 'string' || !/^[a-z0-9-]{3,60}$/.test(slug)) return { error: 'slug is not valid' };
  const out = { slug, caption: text(caption, 160), credit: text(credit, 100), url: null, mime: null, bytes: null };
  if (typeof dataUrl === 'string' && dataUrl) {
    const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    const bytes = m && Buffer.from(m[1], 'base64');
    const kind = bytes && KINDS.find(([, is]) => is(bytes));
    if (!kind) return { error: 'that is not a JPG, PNG or WebP picture' };
    if (bytes.length > 700 * 1024) return { error: 'the picture is too large' };
    return { ...out, mime: kind[0], bytes };
  }
  if (typeof url === 'string' && /^https:\/\/[^\s"'<>]+$/.test(url) && url.length <= 600) return { ...out, url };
  return { error: 'choose a picture or give a https link' };
}

module.exports = { cleanContent, cleanPicture, LANGS };
