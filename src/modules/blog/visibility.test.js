const test = require("node:test");
const assert = require("node:assert");

// Stand in for the database: remember what each request asked for.
const seen = [];
const record = (result) => async (args) => { seen.push(args.where); return result; };
const prismaPath = require.resolve("../../lib/prisma");
require.cache[prismaPath] = {
  id: prismaPath, filename: prismaPath, loaded: true,
  exports: { blogPost: { findMany: record([]), count: record(0), findFirst: record(null) } },
};

const express = require("express");
const router = require("../../routes/blog.routes");
const { generateToken } = require("../../core/middlewares/auth.middleware");

async function ask(path, token) {
  const app = express().use("/api/blog", router);
  const server = app.listen(0);
  seen.length = 0;
  await fetch(`http://127.0.0.1:${server.address().port}/api/blog${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  server.close();
  return seen.filter((w) => w && w.siteId && !("publishedAt" in w))[0];
}

test("visitors only get published articles, whatever the address says", async () => {
  for (const token of [undefined, "not-a-real-token"]) {
    for (const path of ["/posts?includeUnpublished=true", "/posts?status=draft", "/posts/some-slug?preview=true"]) {
      const where = await ask(path, token);
      assert.strictEqual(where.published, true, path);
      assert.strictEqual(where.status, "published", path);
    }
  }
});

test("a signed-in caller can still list and preview drafts", async () => {
  const token = generateToken(1, "editor@example.com");
  assert.strictEqual((await ask("/posts?includeUnpublished=true", token)).status, undefined);
  assert.strictEqual((await ask("/posts?status=draft", token)).status, "draft");
  assert.strictEqual((await ask("/posts/some-slug?preview=true", token)).status, undefined);
});
