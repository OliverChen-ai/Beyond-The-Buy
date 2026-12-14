import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createApp } from "../src/app.mjs";
import { LocalPurchaseStore } from "../src/purchases.mjs";

const BASE_ORIGIN = "http://localhost:3000";
const ACCOUNT_A = {
  id: "test:A",
  name: "Test player A",
  email: "a@example.test",
};
const ACCOUNT_B = {
  id: "test:B",
  name: "Test player B",
  email: "b@example.test",
};

// Only this test harness accepts these headers. Production authentication is
// injected by server.mjs after the identity provider verifies the session.
function testAuthentication(req, _res, next) {
  req.account =
    { a: ACCOUNT_A, b: ACCOUNT_B }[req.get("x-test-account")] ?? null;
  next();
}

async function fixture(t) {
  const directory = await mkdtemp(path.join(tmpdir(), "beyond-the-buy-test-"));
  const filePath = path.join(directory, "data", "purchases.json");
  const publicDir = path.join(directory, "public");
  await mkdir(path.join(publicDir, "after-you-buy"), { recursive: true });
  await writeFile(
    path.join(publicDir, "index.html"),
    "<h1>Public game discovery</h1>",
  );
  await writeFile(
    path.join(publicDir, "after-you-buy", "index.html"),
    "<h1>Private journal</h1>",
  );

  const store = new LocalPurchaseStore({ filePath });
  await store.initialize();
  const app = createApp({
    store,
    authenticationMiddleware: testAuthentication,
    baseUrl: BASE_ORIGIN,
    publicDir,
    logger: { error() {}, warn() {}, info() {}, log() {} },
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = `http://127.0.0.1:${server.address().port}`;

  t.after(async () => {
    const stopped = new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    server.closeAllConnections();
    await stopped;
    await store.close();
    await rm(directory, { recursive: true, force: true });
  });

  async function request(method, pathname, options = {}) {
    const { account = "a", json, body, headers = {} } = options;
    const requestHeaders = { ...headers };
    if (account !== null) requestHeaders["x-test-account"] = account;
    let requestBody = body;
    if (Object.hasOwn(options, "json")) {
      requestHeaders["content-type"] = "application/json";
      requestBody = JSON.stringify(json);
    }
    const response = await fetch(`${address}${pathname}`, {
      method,
      headers: requestHeaders,
      body: requestBody,
      redirect: "manual",
    });
    const text = await response.text();
    const contentType = response.headers.get("content-type") ?? "";
    return {
      status: response.status,
      headers: response.headers,
      text,
      json:
        contentType.includes("application/json") && text
          ? JSON.parse(text)
          : undefined,
    };
  }

  async function create(gameTitle = "DEMO - Test game", options = {}) {
    const response = await request("POST", "/api/purchases", {
      ...options,
      json: { gameTitle, ...options.json },
    });
    assert.equal(response.status, 201, response.text);
    return response.json;
  }

  return { request, create, store, filePath };
}

function assertJsonError(response, status) {
  assert.equal(response.status, status, response.text);
  assert.match(response.headers.get("content-type") ?? "", /application\/json/);
  assert.equal(typeof response.json.error, "string");
  assert.ok(response.json.error.length > 0);
}

test("signed-out visitors can browse the public page but cannot open the journal or its API", async (t) => {
  const { request } = await fixture(t);
  const publicPage = await request("GET", "/", { account: null });
  assert.equal(publicPage.status, 200);
  assert.match(publicPage.text, /Public game discovery/);

  const journal = await request("GET", "/after-you-buy/", { account: null });
  assert.equal(journal.status, 303);
  assert.equal(
    journal.headers.get("location"),
    "/auth/login?returnTo=%2Fafter-you-buy%2F",
  );
  assert.match(journal.headers.get("cache-control") ?? "", /no-store/);
  assert.doesNotMatch(journal.text, /<h1>Private journal/);

  const id = "507f1f77bcf86cd799439011";
  for (const [method, url, json] of [
    ["GET", "/api/me"],
    ["GET", "/api/purchases"],
    ["GET", `/api/purchases/${id}`],
    ["POST", "/api/purchases", { gameTitle: "Attempt without a session" }],
    [
      "PUT",
      `/api/purchases/${id}`,
      { reflection: "Attempt without a session" },
    ],
    ["DELETE", `/api/purchases/${id}`],
  ]) {
    const options = { account: null };
    if (json) options.json = json;
    const response = await request(method, url, options);
    assertJsonError(response, 401);
    assert.match(response.headers.get("cache-control") ?? "", /no-store/);
  }
});

test("account responses identify the verified session and cannot be cached", async (t) => {
  const { request } = await fixture(t);
  const response = await request("GET", "/api/me");
  assert.equal(response.status, 200);
  assert.deepEqual(response.json, { user: ACCOUNT_A, storage: "local-demo" });
  assert.equal(response.headers.get("x-user-id"), ACCOUNT_A.id);
  assert.match(response.headers.get("cache-control") ?? "", /no-store/);

  const list = await request("GET", "/api/purchases", { account: "b" });
  assert.deepEqual(list.json, []);
  assert.equal(list.headers.get("x-user-id"), ACCOUNT_B.id);
  assert.match(list.headers.get("cache-control") ?? "", /no-store/);
});

test("two accounts can manage their own purchases but cannot read, edit or delete each other’s records", async (t) => {
  const { request, create } = await fixture(t);
  const a = await create("DEMO - Player A game", {
    json: { reflection: "A private note" },
  });
  const b = await create("DEMO - Player B game", { account: "b" });

  const aList = await request("GET", "/api/purchases");
  const bList = await request("GET", "/api/purchases", { account: "b" });
  assert.deepEqual(
    aList.json.map((row) => row._id),
    [a._id],
  );
  assert.deepEqual(
    bList.json.map((row) => row._id),
    [b._id],
  );
  assert.equal(aList.headers.get("x-user-id"), ACCOUNT_A.id);

  for (const [method, extra] of [
    ["GET", {}],
    ["PUT", { json: { reflection: "B attempted to overwrite A" } }],
    ["DELETE", {}],
  ]) {
    const response = await request(method, `/api/purchases/${a._id}`, {
      account: "b",
      ...extra,
    });
    assertJsonError(response, 404);
    assert.equal(response.headers.get("x-user-id"), ACCOUNT_B.id);
  }

  const unchanged = await request("GET", `/api/purchases/${a._id}`);
  assert.equal(unchanged.status, 200);
  assert.equal(unchanged.json.reflection, "A private note");

  const edited = await request("PUT", `/api/purchases/${a._id}`, {
    json: {
      playStatus: "playing",
      ratingStars: 4,
      reflection: "A revised their own note",
    },
  });
  assert.equal(edited.status, 200, edited.text);
  assert.equal(edited.json.ratingStars, 4);
  assert.equal(edited.json.reflection, "A revised their own note");

  const deleted = await request("DELETE", `/api/purchases/${a._id}`);
  assert.equal(deleted.status, 200);
  assert.equal(deleted.json.deletedId, a._id);
  assertJsonError(await request("GET", `/api/purchases/${a._id}`), 404);
  const bStillPresent = await request("GET", `/api/purchases/${b._id}`, {
    account: "b",
  });
  assert.equal(bStillPresent.status, 200);
  assert.equal(bStillPresent.json.gameTitle, b.gameTitle);
});

test("clients cannot choose or transfer a record’s owner", async (t) => {
  const { request, create } = await fixture(t);
  const spoofedCreate = await request("POST", "/api/purchases", {
    json: { gameTitle: "Spoof attempt", ownerId: ACCOUNT_B.id },
  });
  assertJsonError(spoofedCreate, 400);
  assert.deepEqual((await request("GET", "/api/purchases")).json, []);

  const record = await create();
  const spoofedUpdate = await request("PUT", `/api/purchases/${record._id}`, {
    json: { reflection: "Should not save", ownerId: ACCOUNT_B.id },
  });
  assertJsonError(spoofedUpdate, 400);
  assert.equal(
    (await request("GET", `/api/purchases/${record._id}`)).json.reflection,
    "",
  );
  assertJsonError(
    await request("GET", `/api/purchases/${record._id}`, { account: "b" }),
    404,
  );
});

test("a stale browser tab cannot read or save after the active account changes", async (t) => {
  const { request } = await fixture(t);
  const staleHeaders = { "x-expected-user-id": ACCOUNT_A.id };
  for (const [method, url, json] of [
    ["GET", "/api/purchases"],
    ["POST", "/api/purchases", { gameTitle: "Should not become B’s purchase" }],
  ]) {
    const options = { account: "b", headers: staleHeaders };
    if (json) options.json = json;
    const response = await request(method, url, options);
    assertJsonError(response, 409);
    assert.equal(response.json.code, "ACCOUNT_CHANGED");
    assert.equal(response.headers.get("x-user-id"), ACCOUNT_B.id);
  }
  assert.deepEqual(
    (await request("GET", "/api/purchases", { account: "b" })).json,
    [],
  );

  const valid = await request("POST", "/api/purchases", {
    account: "b",
    headers: { "x-expected-user-id": ACCOUNT_B.id },
    json: { gameTitle: "B’s own purchase" },
  });
  assert.equal(valid.status, 201, valid.text);
  assertJsonError(
    await request("GET", "/api/purchases", {
      account: null,
      headers: { "x-expected-user-id": ACCOUNT_A.id },
    }),
    401,
  );
});

test("not rated remains null while one star is valid and zero or six stars are rejected", async (t) => {
  const { request, create } = await fixture(t);
  const record = await create();
  assert.equal(record.ratingStars, null);

  for (const ratingStars of [0, 6]) {
    assertJsonError(
      await request("POST", "/api/purchases", {
        json: { gameTitle: "Invalid rating", ratingStars },
      }),
      400,
    );
    assertJsonError(
      await request("PUT", `/api/purchases/${record._id}`, {
        json: { ratingStars },
      }),
      400,
    );
  }
  assert.equal(
    (await request("GET", `/api/purchases/${record._id}`)).json.ratingStars,
    null,
  );

  const oneStar = await request("PUT", `/api/purchases/${record._id}`, {
    json: { ratingStars: 1 },
  });
  assert.equal(oneStar.status, 200);
  assert.equal(oneStar.json.ratingStars, 1);
  const cleared = await request("PUT", `/api/purchases/${record._id}`, {
    json: { ratingStars: null },
  });
  assert.equal(cleared.status, 200);
  assert.equal(cleared.json.ratingStars, null);
  const explicitNull = await create("Explicitly unrated", {
    json: { ratingStars: null },
  });
  assert.equal(explicitNull.ratingStars, null);
});

test("invalid purchase fields are rejected without changing saved records", async (t) => {
  const { request, create } = await fixture(t);
  const invalidInputs = [
    {},
    { gameTitle: "   " },
    { gameTitle: "Bad amount", amountMinor: -1, currency: "CAD" },
    { gameTitle: "Bad amount", amountMinor: 19.99, currency: "CAD" },
    { gameTitle: "Ambiguous amount", amountMinor: 1999 },
    { gameTitle: "Bad status", playStatus: "invented-status" },
  ];
  for (const json of invalidInputs) {
    assertJsonError(await request("POST", "/api/purchases", { json }), 400);
  }
  assert.deepEqual((await request("GET", "/api/purchases")).json, []);

  const record = await create("Valid original title");
  assertJsonError(
    await request("PUT", `/api/purchases/${record._id}`, { json: {} }),
    400,
  );
  assertJsonError(
    await request("PUT", `/api/purchases/${record._id}`, {
      json: { gameTitle: "" },
    }),
    400,
  );
  assert.equal(
    (await request("GET", `/api/purchases/${record._id}`)).json.gameTitle,
    "Valid original title",
  );

  for (const method of ["GET", "PUT", "DELETE"]) {
    const options =
      method === "PUT" ? { json: { reflection: "No record" } } : {};
    assertJsonError(
      await request(method, "/api/purchases/not-an-object-id", options),
      400,
    );
  }
});

test("missing, malformed and oversized JSON bodies return structured client errors", async (t) => {
  const { request, create } = await fixture(t);
  assertJsonError(await request("POST", "/api/purchases"), 400);
  assertJsonError(
    await request("POST", "/api/purchases", {
      body: "",
      headers: { "content-type": "application/json" },
    }),
    400,
  );
  assertJsonError(
    await request("POST", "/api/purchases", {
      body: '{"gameTitle":',
      headers: { "content-type": "application/json" },
    }),
    400,
  );
  for (const json of [null, [], "a JSON string"]) {
    assertJsonError(await request("POST", "/api/purchases", { json }), 400);
  }
  assertJsonError(
    await request("POST", "/api/purchases", {
      json: { gameTitle: "Too large", reflection: "x".repeat(50_000) },
    }),
    413,
  );

  const record = await create();
  for (const [method, url] of [
    ["POST", "/api/purchases"],
    ["PUT", `/api/purchases/${record._id}`],
  ]) {
    assertJsonError(
      await request(method, url, {
        body: "gameTitle=Form+submission",
        headers: { "content-type": "application/x-www-form-urlencoded" },
      }),
      415,
    );
  }
});

test("write requests reject a foreign browser origin and accept the configured origin", async (t) => {
  const { request, create } = await fixture(t);
  const record = await create();
  for (const [method, url, json] of [
    ["POST", "/api/purchases", { gameTitle: "Cross-origin creation" }],
    [
      "PUT",
      `/api/purchases/${record._id}`,
      { reflection: "Cross-origin change" },
    ],
    ["DELETE", `/api/purchases/${record._id}`],
  ]) {
    const options = { headers: { origin: "https://foreign.example.test" } };
    if (json) options.json = json;
    assertJsonError(await request(method, url, options), 403);
  }
  assertJsonError(
    await request("POST", "/api/purchases", {
      headers: { "sec-fetch-site": "cross-site" },
      json: { gameTitle: "Cross-site creation" },
    }),
    403,
  );
  const sameOrigin = await request("PUT", `/api/purchases/${record._id}`, {
    headers: { origin: BASE_ORIGIN },
    json: { reflection: "A same-origin change" },
  });
  assert.equal(sameOrigin.status, 200, sameOrigin.text);
  assert.equal(sameOrigin.json.reflection, "A same-origin change");
});

test("records and owner separation survive a new local store instance", async (t) => {
  const { create, store, filePath } = await fixture(t);
  const a = await create("Persistent A", {
    json: { reflection: "Persist this note", ratingStars: null },
  });
  const b = await create("Persistent B", {
    account: "b",
    json: { ratingStars: 3 },
  });
  await store.close();

  const reopened = new LocalPurchaseStore({ filePath });
  await reopened.initialize();
  try {
    const aRecords = await reopened.list(ACCOUNT_A.id);
    const bRecords = await reopened.list(ACCOUNT_B.id);
    assert.deepEqual(
      aRecords.map((row) => row._id),
      [a._id],
    );
    assert.deepEqual(
      bRecords.map((row) => row._id),
      [b._id],
    );
    assert.equal(aRecords[0].reflection, "Persist this note");
    assert.equal(aRecords[0].ratingStars, null);
    assert.equal(bRecords[0].ratingStars, 3);
    assert.equal(await reopened.get(ACCOUNT_B.id, a._id), null);
  } finally {
    await reopened.close();
  }
});

test("concurrent saves persist every record without losing another request’s update", async (t) => {
  const { create, request, filePath } = await fixture(t);
  const created = await Promise.all(
    Array.from({ length: 12 }, (_, i) => create(`Concurrent game ${i}`)),
  );
  const expectedIds = created.map((row) => row._id).sort();
  assert.equal(new Set(expectedIds).size, 12);
  const response = await request("GET", "/api/purchases");
  assert.deepEqual(response.json.map((row) => row._id).sort(), expectedIds);

  const reopened = new LocalPurchaseStore({ filePath });
  await reopened.initialize();
  try {
    assert.deepEqual(
      (await reopened.list(ACCOUNT_A.id)).map((row) => row._id).sort(),
      expectedIds,
    );
  } finally {
    await reopened.close();
  }
});

test("a failed disk write does not commit a record or permanently block later saves", async (t) => {
  const { create, request, filePath } = await fixture(t);
  const initial = await create("Record before disk failure");
  const dataDirectory = path.dirname(filePath);
  const backupDirectory = `${dataDirectory}-saved`;
  await rename(dataDirectory, backupDirectory);
  await writeFile(
    dataDirectory,
    "This file temporarily blocks the data directory.",
  );
  try {
    const failed = await request("POST", "/api/purchases", {
      json: { gameTitle: "Must not commit" },
    });
    assertJsonError(failed, 500);
  } finally {
    await rm(dataDirectory, { force: true });
    await rename(backupDirectory, dataDirectory);
  }
  const later = await create("Record after disk recovery");
  const list = await request("GET", "/api/purchases");
  assert.deepEqual(
    list.json.map((row) => row._id).sort(),
    [initial._id, later._id].sort(),
  );

  const reopened = new LocalPurchaseStore({ filePath });
  await reopened.initialize();
  try {
    assert.deepEqual(
      (await reopened.list(ACCOUNT_A.id)).map((row) => row._id).sort(),
      [initial._id, later._id].sort(),
    );
  } finally {
    await reopened.close();
  }
});

test("the list returns the newest 50 owned records in a deterministic order", async (t) => {
  const { create, request } = await fixture(t);
  const created = [];
  for (let i = 0; i < 52; i++) created.push(await create(`Ordered game ${i}`));
  await create("Another player’s newer record", { account: "b" });
  const list = await request("GET", "/api/purchases");
  assert.equal(list.status, 200);
  assert.equal(list.json.length, 50);
  assert.deepEqual(
    list.json.map((row) => row._id),
    created
      .slice(2)
      .reverse()
      .map((row) => row._id),
  );
});

test("wishlist conversion keeps the same id, excludes wishes and cannot double count", async (t) => {
  const { request } = await fixture(t);
  const add = async (title) =>
    request("POST", "/api/wishes", {
      json: { gameTitle: title, cheapSharkGameId: "123" },
    });
  const row = (await add("Gris")).json;
  assert.equal((await add(" gris ")).json._id, row._id);
  assert.equal((await request("GET", "/api/purchases")).json.length, 0);
  const url = "/api/wishes/" + row._id;
  const json = {
    purchasedOn: "2026-11-02",
    currency: "JPY",
    amountMinor: 100,
    motivation: "Sale",
  };
  assertJsonError(await request("POST", url, { json, account: "b" }), 404);
  assertJsonError(await request("DELETE", url, { account: "b" }), 404);
  assertJsonError(
    await request("POST", url, {
      json: { ...json, purchasedOn: "2026-02-30" },
    }),
    400,
  );
  const results = await Promise.all([
    request("POST", url, { json }),
    request("POST", url, { json }),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 404]);
  const [saved] = (await request("GET", "/api/purchases")).json;
  assert.equal(saved._id, row._id);
  assert.equal(saved.motivation, "Sale");
  assert.equal(saved.cheapSharkGameId, "123");
  assertJsonError(await request("DELETE", url), 404);
});
test("profiles, wishes and budgets are scoped to the current account", async (t) => {
  const { request } = await fixture(t);
  const json = {
    nickname: "Oliver",
    avatar: "Fox",
    bio: "Hi",
    currency: "CAD",
    budget: 12000,
  };
  assert.deepEqual((await request("PUT", "/api/profile", { json })).json, json);
  await request("POST", "/api/wishes", { json: { gameTitle: "A" } });
  const other = (await request("GET", "/api/library", { account: "b" })).json;
  assert.equal(other.items.length, 0);
  assert.equal(other.settings.budget, null);
  assert.deepEqual((await request("GET", "/api/library")).json.settings, json);
  assertJsonError(
    await request("PUT", "/api/profile", { json: { ...json, budget: -1 } }),
    400,
  );
  for (const route of ["library", "profile", "wishes"])
    assertJsonError(
      await request("GET", "/api/" + route, { account: null }),
      401,
    );
  assertJsonError(
    await request("PUT", "/api/profile", {
      json,
      headers: { "x-expected-user-id": "test:B" },
    }),
    409,
  );
});
test("new journal fields validate and full library includes older records", async (t) => {
  const { request, create } = await fixture(t);
  for (let i = 0; i < 51; i++) await create("Title " + i);
  assert.equal((await request("GET", "/api/library")).json.items.length, 51);
  for (const json of [
    { hours: -1 },
    { motivation: "unknown" },
    { purchasedOn: "n/a" },
  ])
    assertJsonError(
      await request("POST", "/api/purchases", {
        json: { gameTitle: "Title", ...json },
      }),
      400,
    );
});
