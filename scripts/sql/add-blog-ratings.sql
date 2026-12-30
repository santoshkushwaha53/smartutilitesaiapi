-- Reader star ratings for articles: one row per reader per article.
CREATE TABLE IF NOT EXISTS "BlogRating" (
  "postId"    TEXT NOT NULL,
  "voter"     TEXT NOT NULL,
  "network"   TEXT NOT NULL,
  "stars"     INTEGER NOT NULL CHECK ("stars" BETWEEN 1 AND 5),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("postId", "voter")
);
