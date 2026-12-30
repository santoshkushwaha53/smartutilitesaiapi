const test = require("node:test");
const assert = require("node:assert");
const { createRatings, MAX_PER_WINDOW } = require("./ratings");

const prisma = (published = true) => ({
  blogPost: { findFirst: async () => (published ? { id: "p1" } : null) },
  $queryRaw: async (parts) => (parts.join("").includes('"voter" <>') ? [{ count: 0 }] : [{ average: 4.26, count: 3 }]),
  $executeRaw: async () => 1,
});
const vote = { postId: "p1", voterId: "abcdefgh-12345678", ip: "1.2.3.4", stars: 5 };

test("a good rating is saved and the new average returned", async () => {
  const r = await createRatings(prisma()).rate(vote);
  assert.deepStrictEqual(r, { status: 200, rating: { average: 4.3, count: 3 } });
});

test("bad stars, a missing reader id and unpublished articles are refused", async () => {
  const ratings = createRatings(prisma());
  for (const stars of [0, 6, 2.5, "5", undefined]) assert.strictEqual((await ratings.rate({ ...vote, stars })).status, 400);
  assert.strictEqual((await ratings.rate({ ...vote, voterId: "short" })).status, 400);
  assert.strictEqual((await createRatings(prisma(false)).rate(vote)).status, 404);
});

test("one network cannot rate without limit", async () => {
  const ratings = createRatings(prisma());
  for (let i = 0; i < MAX_PER_WINDOW; i++) assert.strictEqual((await ratings.rate(vote)).status, 200);
  assert.strictEqual((await ratings.rate(vote)).status, 429);
});
