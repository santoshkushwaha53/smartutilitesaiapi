const test = require("node:test");
const assert = require("node:assert");

// Stand in for the database: remember what each request asked for.
const seen = [];
const record = (result) => async (args) => { seen.push(args.where); return result; };
const prismaPath = require.resolve("../../lib/prisma");
require.cache[prismaPath] = {
  id: prismaPath, filename: prismaPath, loaded: true,
  exports: { user: { findUnique: async () => null }, blogPost: { findMany: record([]), count: record(0), findFirst: record(null) } },
};

// user.service makes its own client: point it at the same stand-in.
const clientPath = require.resolve("@prisma/client");
require.cache[clientPath] = {
  id: clientPath, filename: clientPath, loaded: true,
  exports: { ...require("@prisma/client"), PrismaClient: function () { return require.cache[prismaPath].exports; } },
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
  for (const token of [undefined, "not-a-real-token", generateToken(2, "someone@example.com"), generateToken(3, "Admin@indiaph.com")]) {
    for (const path of ["/posts?includeUnpublished=true", "/posts?status=draft", "/posts/some-slug?preview=true"]) {
      const where = await ask(path, token);
      assert.strictEqual(where.published, true, path);
      assert.strictEqual(where.status, "published", path);
    }
  }
});

test("the admin can still list and preview drafts", async () => {
  const token = generateToken(1, "admin@indiaph.com");
  assert.strictEqual((await ask("/posts?includeUnpublished=true", token)).status, undefined);
  assert.strictEqual((await ask("/posts?status=draft", token)).status, "draft");
  assert.strictEqual((await ask("/posts/some-slug?preview=true", token)).status, undefined);
});

test("admin actions refuse other accounts and only the admin can use them", async () => {
  const { authMiddleware, signedInMiddleware } = require("../../core/middlewares/auth.middleware");
  const run = (guard, email) => {
    let status = 0;
    const req = { headers: email ? { authorization: `Bearer ${generateToken(1, email)}` } : {} };
    guard(req, { status(c) { status = c; return { json() {} }; } }, () => { status = 200; });
    return status;
  };
  assert.strictEqual(run(authMiddleware, "admin@indiaph.com"), 200);
  assert.strictEqual(run(authMiddleware, "someone@example.com"), 403);
  assert.strictEqual(run(authMiddleware), 401);
  assert.strictEqual(run(signedInMiddleware, "someone@example.com"), 200);
  // A token signed with the sample secret from the source code must not work.
  const forged = require("jsonwebtoken").sign({ userId: 1, email: "admin@indiaph.com" }, "your-secret-key-change-in-production");
  assert.strictEqual(require("../../core/middlewares/auth.middleware").isAdmin({ headers: { authorization: `Bearer ${forged}` } }), false);
});

test("writes need the admin, sign-up is closed and password guessing stops", async () => {
  const app = express().use(express.json())
    .use("/api/auth", require("../../routes/auth.route"))
    .use("/api/seo", require("../../routes/seo.routes"))
    .use("/api/kids", require("../holidays/routes/kids.routes"));
  const server = app.listen(0);
  const send = async (method, path, body) =>
    (await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
      method, headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
    })).status;
  for (const [method, path] of [["POST", "/api/seo/pages"], ["PUT", "/api/seo/pages/1"], ["DELETE", "/api/seo/pages/1"],
    ["POST", "/api/seo/pages/bulk-upsert"], ["POST", "/api/seo/sitemap/regenerate"],
    ["POST", "/api/kids"], ["PUT", "/api/kids/1"], ["DELETE", "/api/kids/1"]]) {
    assert.strictEqual(await send(method, path), 401, `${method} ${path}`);
  }
  assert.strictEqual(await send("POST", "/api/auth/register", { email: "a@b.com", password: "secret1" }), 403);
  assert.strictEqual(await send("POST", "/api/auth/login", { email: "a@b.com", password: "secret1" }), 401);
  const guess = { email: "admin@indiaph.com", password: "wrong-guess" };
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push(await send("POST", "/api/auth/login", guess));
  server.close();
  assert.strictEqual(codes[10], 429);
});
