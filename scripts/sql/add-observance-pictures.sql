-- Pictures the admin adds to a special day: an uploaded file (bytes) or a link (url).
CREATE TABLE IF NOT EXISTS "ObservancePicture" (
  "id"        TEXT PRIMARY KEY,
  "slug"      TEXT NOT NULL,
  "url"       TEXT,
  "mime"      TEXT,
  "bytes"     BYTEA,
  "caption"   TEXT NOT NULL DEFAULT '',
  "credit"    TEXT NOT NULL DEFAULT '',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
