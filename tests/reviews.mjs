import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readdir, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createContext, runInContext } from "node:vm";
import ts from "typescript";
import * as model from "../.test-build/reviews/model.js";
import * as store from "../.test-build/reviews/store.js";
import * as http from "../.test-build/reviews/http.js";

let temporary;
const previousDirectory = process.env.BINGO_DATA_DIR;
before(async () => {
  temporary = await mkdtemp(path.join(os.tmpdir(), "bingo-reviews-"));
  process.env.BINGO_DATA_DIR = temporary;
});
after(async () => {
  if (previousDirectory === undefined) delete process.env.BINGO_DATA_DIR;
  else process.env.BINGO_DATA_DIR = previousDirectory;
  await rm(temporary, { recursive: true, force: true });
});

const source = ts.transpileModule(
  readFileSync(
    new URL("../src/app/api/reviews/route.ts", import.meta.url),
    "utf8",
  ),
  { compilerOptions: { module: ts.ModuleKind.CommonJS } },
).outputText;
const context = createContext({
  exports: {},
  Response,
  URL,
  TextDecoder,
  require: (name) =>
    name.endsWith("/model") ? model : name.endsWith("/http") ? http : store,
});
runInContext(source, context);
const { GET, POST, PATCH, DELETE } = context.exports;

function request(value, options = {}) {
  return new Request("http://localhost/api/reviews", {
    method: options.method ?? "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://localhost",
      ...options.headers,
    },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });
}

test("review validation accepts anonymous authors and only valid comments and ratings", () => {
  assert.deepEqual(
    model.validateReview({ comment: " Muy bueno ", rating: 5 }),
    { name: "", comment: "Muy bueno", rating: 5 },
  );
  assert.deepEqual(
    model.validateReview({ name: " Ana ", comment: " Bien ", rating: 1 }),
    { name: "Ana", comment: "Bien", rating: 1 },
  );
  for (const value of [
    null,
    {},
    { comment: " ", rating: 5 },
    { name: 1, comment: "Bien", rating: 5 },
    { name: "a".repeat(61), comment: "Bien", rating: 5 },
    { comment: "a".repeat(1001), rating: 5 },
    ...[0, 6, 1.5, "5"].map((rating) => ({ comment: "Bien", rating })),
  ])
    assert.equal(typeof model.validateReview(value), "string");
});

test("server persistence handles simultaneous submissions and correct paginated totals", async () => {
  assert.equal((await store.listReviews(1)).total, 0);
  const saved = await Promise.all(
    Array.from({ length: 12 }, (_, index) =>
      store.saveReview({
        name: index ? `User ${index}` : "",
        comment: `Comentario ${index}`,
        rating: (index % 5) + 1,
      }),
    ),
  );
  assert.equal(new Set(saved.map((review) => review.id)).size, 12);
  const first = await store.listReviews(1);
  assert.equal(first.total, 12);
  assert.equal(first.pages, 3);
  assert.equal(first.items.length, 5);
  assert.equal(
    first.average,
    saved.reduce((sum, review) => sum + review.rating, 0) / 12,
  );
  const second = await store.listReviews(2);
  const last = await store.listReviews(99);
  assert.equal(last.page, 3);
  assert.equal(last.items.length, 2);
  assert.equal(
    new Set(
      [...first.items, ...second.items, ...last.items].map(
        (review) => review.id,
      ),
    ).size,
    12,
  );
  assert.equal(
    (await readdir(path.join(temporary, "reviews"))).some((name) =>
      name.endsWith(".tmp"),
    ),
    false,
  );
});

test("API saves anonymous reviews, returns shared results and rejects invalid requests", async () => {
  const created = await POST(
    request({ comment: "<script>alert('test')</script>", rating: 4 }),
  );
  assert.equal(created.status, 201);
  const review = await created.json();
  assert.equal(review.name, "");
  assert.equal(review.comment, "<script>alert('test')</script>");
  const response = await GET(
    new Request("http://localhost/api/reviews?page=1"),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal((await response.json()).total, 13);
  assert.equal((await POST(request({ comment: " ", rating: 5 }))).status, 400);
  assert.equal((await POST(request("not JSON"))).status, 400);
  assert.equal(
    (
      await POST(
        request(
          { comment: "Hi", rating: 4 },
          { headers: { Origin: "http://another-site" } },
        ),
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await POST(
        request(
          { comment: "Hi", rating: 4 },
          { headers: { "Content-Type": "text/plain" } },
        ),
      )
    ).status,
    415,
  );
  assert.equal((await POST(request("a".repeat(9000)))).status, 413);
  assert.equal(
    (await GET(new Request("http://localhost/api/reviews?page=-1"))).status,
    400,
  );
  assert.equal((await store.listReviews(1)).total, 13);
});

test("API reports unavailable persistence instead of pretending to save", async () => {
  const blocked = path.join(temporary, "not-a-directory");
  await writeFile(blocked, "test");
  process.env.BINGO_DATA_DIR = blocked;
  try {
    assert.equal(
      (await POST(request({ comment: "Test", rating: 5 }))).status,
      503,
    );
    assert.equal(
      (await GET(new Request("http://localhost/api/reviews"))).status,
      503,
    );
  } finally {
    process.env.BINGO_DATA_DIR = temporary;
  }
});

test("only the author's browser can edit and delete; public data never exposes ownership secrets", async () => {
  const baseline = await store.listReviews(1);
  const created = await POST(
    request({ name: "Ana", comment: "Mi comentario", rating: 3 }),
  );
  const cookie = created.headers.get("set-cookie").split(";")[0];
  assert.match(created.headers.get("set-cookie"), /HttpOnly/);
  const original = await created.json();
  assert.equal(original.canManage, true);
  assert.equal(original.ownerHash, undefined);
  const publicPage = await GET(new Request("http://localhost/api/reviews"));
  const publicData = await publicPage.json();
  assert.equal(
    publicData.items.find((review) => review.id === original.id).canManage,
    false,
  );
  assert.equal(JSON.stringify(publicData).includes("ownerHash"), false);
  const ownPage = await GET(
    new Request("http://localhost/api/reviews", {
      headers: { Cookie: cookie },
    }),
  );
  assert.equal(
    (await ownPage.json()).items.find((review) => review.id === original.id)
      .canManage,
    true,
  );
  const edit = {
    id: original.id,
    name: "",
    comment: "Comentario editado",
    rating: 5,
  };
  assert.equal((await PATCH(request(edit, { method: "PATCH" }))).status, 403);
  assert.equal(
    (await DELETE(request({ id: original.id }, { method: "DELETE" }))).status,
    403,
  );
  const edited = await PATCH(
    request(edit, { method: "PATCH", headers: { Cookie: cookie } }),
  );
  assert.equal(edited.status, 200);
  const updated = await edited.json();
  assert.equal(updated.id, original.id);
  assert.equal(updated.createdAt, original.createdAt);
  assert.equal(updated.name, "");
  assert.equal(updated.comment, "Comentario editado");
  assert.equal(updated.rating, 5);
  const summary = await store.listReviews(1);
  assert.equal(summary.total, baseline.total + 1);
  assert.equal(
    summary.average,
    (baseline.average * baseline.total + 5) / summary.total,
  );
  assert.equal(
    (
      await PATCH(
        request(
          { ...edit, rating: 6 },
          { method: "PATCH", headers: { Cookie: cookie } },
        ),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await DELETE(
        request(
          { id: "../invalid" },
          { method: "DELETE", headers: { Cookie: cookie } },
        ),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await DELETE(
        request(
          { id: original.id },
          { method: "DELETE", headers: { Cookie: cookie } },
        ),
      )
    ).status,
    200,
  );
  assert.equal((await store.listReviews(1)).total, baseline.total);
  assert.equal(
    (
      await PATCH(
        request(edit, { method: "PATCH", headers: { Cookie: cookie } }),
      )
    ).status,
    404,
  );
});

test("legacy reviews remain visible and a concurrent edit cannot resurrect a deleted review", async () => {
  const legacy = await store.saveReview({
    name: "Antes",
    comment: "Antiguo",
    rating: 2,
  });
  await assert.rejects(
    store.updateReview(
      legacy.id,
      { name: "Otro", comment: "No autorizado", rating: 1 },
      "new-owner",
    ),
    { status: 403 },
  );
  const owned = await store.saveReview(
    { name: "", comment: "Nuevo", rating: 5 },
    "owner",
  );
  const results = await Promise.allSettled([
    store.deleteReview(owned.id, "owner"),
    store.updateReview(
      owned.id,
      { name: "", comment: "No debe volver", rating: 1 },
      "owner",
    ),
  ]);
  assert.equal(results[0].status, "fulfilled");
  assert.equal(results[1].status, "rejected");
  assert.equal(results[1].reason.status, 404);
  const pages = await store.listReviews(1);
  const all = (
    await Promise.all(
      Array.from({ length: pages.pages }, (_, index) =>
        store.listReviews(index + 1),
      ),
    )
  ).flatMap((page) => page.items);
  assert.ok(all.some((review) => review.id === legacy.id));
  assert.equal(
    all.some((review) => review.id === owned.id),
    false,
  );
});
