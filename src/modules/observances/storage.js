'use strict';
// Special day pictures live in Cloudflare R2; the database keeps only their address.
const { S3Client, PutObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');

const NEEDED = ['R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET', 'R2_PUBLIC_BASE'];
const EXT = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' };

// The other apps name two of these differently, so either name works.
const OTHER = { R2_BUCKET: 'R2_BUCKET_NAME', R2_PUBLIC_BASE: 'R2_PUBLIC_URL' };
// Pasted values often carry spaces, new lines or quotes.
const env = (k) => String(process.env[k] || process.env[OTHER[k]] || '').trim().replace(/^["']|["']$/g, '').trim();
// Cloudflare shows the account both as an ID and as a full S3 address; accept either.
const accountId = () => env('R2_ACCOUNT_ID').replace(/^https?:\/\//, '').split(/[./]/)[0];

const missing = () => NEEDED.filter((k) => !env(k));
const publicBase = () => {
  const base = env('R2_PUBLIC_BASE').replace(/\/+$/, '');
  return !base || /^https?:\/\//.test(base) ? base : `https://${base}`;
};

/** What to tell the admin when R2 refuses. Names the setting to check and never shows a value. */
function explain(e) {
  const code = e?.name || e?.Code || 'Error';
  const hint = {
    InvalidAccessKeyId: 'R2_ACCESS_KEY_ID is wrong.',
    Unauthorized: 'The R2 key was refused. Check R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY.',
    InvalidArgument: 'The R2 key looks wrong. Use the Access Key ID and Secret Access Key, not the API token value.',
    SignatureDoesNotMatch: 'R2_SECRET_ACCESS_KEY does not match R2_ACCESS_KEY_ID.',
    AccessDenied: 'The key is not allowed to write to this bucket. It needs Object Read & Write on the bucket in R2_BUCKET.',
    NoSuchBucket: 'No bucket with the name in R2_BUCKET.',
  }[code] || (/ENOTFOUND|EPROTO|handshake|ECONNREFUSED/i.test(`${e?.code} ${e?.message}`) ? 'Could not reach R2. Check R2_ACCOUNT_ID.' : 'Check the R2 settings on Render.');
  return `R2 refused the picture (${code}). ${hint}`;
}

let client;
const s3 = () => (client ||= new S3Client({
  region: 'auto',
  endpoint: `https://${accountId()}.r2.cloudflarestorage.com`,
  credentials: { accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY') },
  // newer SDKs add checksums by default, which S3 look-alikes do not all accept
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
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

module.exports = { missing, put, remove, keyOf, explain };
