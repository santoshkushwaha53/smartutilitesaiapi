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
  const sourceUrl = text(d.sourceUrl, 400);
  if (sourceUrl && !/^https:\/\/\S+$/.test(sourceUrl)) return { error: 'the source link must start with https://' };
  if (sourceUrl) Object.assign(clean, { sourceUrl, sourceLabel: text(d.sourceLabel, 120) });
  if (status === 'published' && (!clean.name || !clean.story.length)) return { error: 'a name and a story are needed before publishing' };
  return { slug, lang, status, data: clean };
}

module.exports = { cleanContent, LANGS };
