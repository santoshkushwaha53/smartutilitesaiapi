'use strict';
const axios = require('axios');
const crypto = require('crypto');
const { detectKind } = require('./kind');

const USER_AGENT = 'Mozilla/5.0 (compatible; IndiaPublicHolidaysBot/1.0; +https://indiapublicholidays.com)';

/** Fetch one source document once. Returns what the admin needs to show: kind, text, hash, remote last-modified. */
async function fetchDocument(url) {
  const res = await axios.get(url, {
    headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/pdf,application/rss+xml,*/*' },
    timeout: 25000, maxRedirects: 5, responseType: 'arraybuffer', maxContentLength: 25 * 1024 * 1024,
    validateStatus: (s) => s >= 200 && s < 400,
  });
  const buf = Buffer.from(res.data);
  const contentType = String(res.headers['content-type'] || '');
  const kind = detectKind({ url, contentType, head: buf });
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  const lm = res.headers['last-modified'] ? new Date(res.headers['last-modified']) : null;
  let text = '';
  if (kind === 'pdf') {
    const pdfParse = require('pdf-parse');
    text = (await pdfParse(buf)).text;
  } else if (kind !== 'image') {
    text = buf.toString('utf8');
  }
  return { kind, text, hash, contentType, bytes: buf.length, remoteLastModified: lm && !Number.isNaN(lm.getTime()) ? lm : null };
}

module.exports = { fetchDocument };
