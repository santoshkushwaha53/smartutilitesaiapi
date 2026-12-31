'use strict';
// Special day pictures live in Cloudflare R2; the database keeps only their address.
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');

const NEEDED = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE'];
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

// The other apps name two of these differently, so either name works.
const OTHER = { R2_BUCKET: 'R2_BUCKET_NAME', R2_PUBLIC_BASE: 'R2_PUBLIC_URL' };
const env = (k) => process.env[k] || process.env[OTHER[k]] || '';

const missing = () => NEEDED.filter((k) => !env(k));
const publicBase = () => String(env('R2_PUBLIC_BASE')).replace(/\/+$/, '');

let client;
const s3 = () => (client ||= new S3Client({
  region: 'auto',
  endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY },
}));

async function put(slug, id, mime, bytes) {
  const key = `observances/${slug}/${id}.${EXT[mime]}`;
  await s3().send(new PutObjectCommand({ Bucket: env('R2_BUCKET'), Key: key, Body: bytes, ContentType: mime, CacheControl: 'public, max-age=31536000, immutable' }));
  return `${publicBase()}/${key}`;
}

/** The object key of one of our own pictures, or null for a link to somewhere else. */
function keyOf(url) {
  const base = publicBase();
  return base && typeof url === 'string' && url.startsWith(`${base}/observances/`) ? url.slice(base.length + 1) : null;
}

async function remove(url) {
  const key = keyOf(url);
  if (key && !missing().length) await s3().send(new DeleteObjectCommand({ Bucket: env('R2_BUCKET'), Key: key }));
}

module.exports = { missing, put, remove, keyOf };
