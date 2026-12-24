// Fashion Calendar Studio: admin-only storage endpoints for Cloudflare R2.
// Visitors never call this API. They read manifest.json and the images straight from the public R2 address.
//
// Env (Render):
//   R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET
//   R2_PUBLIC_BASE        public address of the bucket, e.g. https://cdn.indiapublicholidays.com (no trailing slash)
//   FASHION_ADMIN_EMAILS  comma-separated admin emails allowed to upload/publish (route is closed if unset)
const express = require('express');
const { S3Client, PutObjectCommand, GetObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const auth = require('../../middleware/auth.middleware');

const router = express.Router();

const MAX_IMAGE_BYTES = 2.5 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 1024 * 1024;
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };
const IMAGE_CACHE = 'public, max-age=31536000, immutable';
const MANIFEST_CACHE = 'public, max-age=300';
const MANIFEST_KEY = 'fashion/manifest.json';

let client;
function s3() {
  if (!client) {
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = process.env;
    client = new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
  }
  return client;
}

const configured = () =>
  ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE'].every((k) => !!process.env[k]);
const publicBase = () => String(process.env.R2_PUBLIC_BASE || '').replace(/\/+$/, '');

// Registration on this API is open, so being logged in is not enough: only listed admin emails may write to storage.
function fashionAdmin(req, res, next) {
  const allow = String(process.env.FASHION_ADMIN_EMAILS || '')
    .split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
  const email = String(req.user?.email || '').toLowerCase();
  if (!allow.length || !allow.includes(email)) return res.status(403).json({ message: 'Not allowed' });
  if (!configured()) return res.status(503).json({ message: 'Storage is not configured on the server' });
  next();
}

router.use(auth, fashionAdmin);

// GET /api/fashion/config
router.get('/config', (_req, res) => {
  res.json({ publicBase: publicBase(), manifestUrl: `${publicBase()}/${MANIFEST_KEY}`, maxImageBytes: MAX_IMAGE_BYTES, types: Object.keys(TYPES) });
});

// POST /api/fashion/sign-upload  { modelId, files: [{ name: "01" | "portrait" ... "12", contentType, size }] }
// Returns one short-lived PUT URL per file. The browser uploads straight to R2 and must send the returned headers.
router.post('/sign-upload', async (req, res) => {
  try {
    const { modelId, files } = req.body || {};
    if (!/^[a-z0-9-]{2,40}$/.test(String(modelId || ''))) return res.status(400).json({ message: 'Invalid model id' });
    if (!Array.isArray(files) || !files.length || files.length > 13) return res.status(400).json({ message: 'Send 1 to 13 files' });

    const stamp = Date.now().toString(36);
    const out = [];
    for (const f of files) {
      const stem = String(f?.name || '');
      const ext = TYPES[f?.contentType];
      if (!/^(portrait|0[1-9]|1[0-2])$/.test(stem)) return res.status(400).json({ message: `Bad file name "${stem}"` });
      if (!ext) return res.status(400).json({ message: 'Only WebP, JPEG or PNG images are allowed' });
      if (!(f.size > 0 && f.size <= MAX_IMAGE_BYTES)) return res.status(400).json({ message: `${stem} must be under 2.5 MB` });

      // New key each upload (stamp) so replaced photos are never served stale from the CDN cache.
      const key = `fashion/models/${modelId}/${stem}-${stamp}.${ext}`;
      const cmd = new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: key, ContentType: f.contentType, CacheControl: IMAGE_CACHE });
      const uploadUrl = await getSignedUrl(s3(), cmd, { expiresIn: 300, signableHeaders: new Set(['content-type', 'cache-control']) });
      out.push({ name: stem, key, uploadUrl, url: `${publicBase()}/${key}`, headers: { 'Content-Type': f.contentType, 'Cache-Control': IMAGE_CACHE } });
    }
    res.json({ files: out });
  } catch (e) {
    console.error('fashion sign-upload', e);
    res.status(500).json({ message: 'Could not prepare the upload' });
  }
});

function validManifest(m) {
  if (!m || typeof m !== 'object') return 'Manifest must be an object';
  for (const k of ['collections', 'models', 'samples']) if (!Array.isArray(m[k])) return `"${k}" must be a list`;
  if (!m.templates || typeof m.templates !== 'object') return '"templates" must be an object';
  const base = publicBase();
  const okUrl = (u) => !u || (typeof u === 'string' && (u.startsWith(`${base}/`) || /^\/assets\//.test(u)));
  const ids = new Set();
  for (const x of m.models) {
    if (!/^[a-z0-9-]{2,40}$/.test(String(x.id || ''))) return `Bad model id "${x.id}"`;
    if (ids.has(x.id)) return `Duplicate model id "${x.id}"`;
    ids.add(x.id);
    if (!okUrl(x.portrait)) return `Model ${x.id}: portrait must be on the bucket address`;
    for (const i of x.images || []) if (!okUrl(i.url)) return `Model ${x.id} month ${i.month}: image must be on the bucket address`;
  }
  for (const c of m.collections) if (!okUrl(c.cover)) return `Collection ${c.id}: cover must be on the bucket address`;
  return null;
}

// PUT /api/fashion/manifest  (the publish step: this is what visitors will load)
router.put('/manifest', async (req, res) => {
  try {
    const manifest = req.body;
    const bad = validManifest(manifest);
    if (bad) return res.status(400).json({ message: bad });
    manifest.updatedAt = new Date().toISOString();
    const body = JSON.stringify(manifest);
    if (Buffer.byteLength(body) > MAX_MANIFEST_BYTES) return res.status(400).json({ message: 'Manifest is too large' });

    // Keep the previous live manifest so a bad publish can be rolled back.
    try {
      const prev = await s3().send(new GetObjectCommand({ Bucket: process.env.R2_BUCKET, Key: MANIFEST_KEY }));
      const prevText = await prev.Body.transformToString();
      await s3().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: `fashion/backups/manifest-${Date.now()}.json`, Body: prevText, ContentType: 'application/json' }));
    } catch { /* first publish: nothing to back up */ }

    await s3().send(new PutObjectCommand({ Bucket: process.env.R2_BUCKET, Key: MANIFEST_KEY, Body: body, ContentType: 'application/json', CacheControl: MANIFEST_CACHE }));
    res.json({ ok: true, url: `${publicBase()}/${MANIFEST_KEY}`, updatedAt: manifest.updatedAt });
  } catch (e) {
    console.error('fashion publish', e);
    res.status(500).json({ message: 'Could not publish' });
  }
});

module.exports = router;
