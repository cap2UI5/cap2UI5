// A roundtrip gives the framework away while it waits outside it - for the
// database, for an async main( ) - where the runtime can (outside( ) of
// @abap2ui5/node-runtime, srv/turn.mjs; plugin/lib/turn.js). Then another
// user's roundtrip runs meanwhile, and what main( ) calls on client.raw goes
// back into the framework in its own roundtrip's state.
//
// On SQLite the roundtrips still take turns: a roundtrip is a transaction,
// and SQLite has one connection. The overlap is a PostgreSQL test.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { SQLITE, action, logged, post, serve } from "./server.mjs";

const require = createRequire(import.meta.url);
const { givesTurn } = require("@cap2ui5/cds-plugin/lib/turn");

const s = serve();

const start = async (app, user) => {
  const r = await post(s.url, { app, user });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  return r.json.S_FRONT.ID;
};

test("while one main( ) awaits, another user's roundtrip is answered", async (t) => {
  if (SQLITE) return t.skip("SQLite: one connection, the roundtrips take turns");
  if (!givesTurn()) return t.skip("the runtime keeps the turn for the whole roundtrip (no outside( ))");
  const slow = await start("ZCL_JS_SLOW", "alice");
  const hello = await start("ZCL_JS_HELLO", "bob");
  const waiting = post(s.url, { app: "ZCL_JS_SLOW", id: slow, event: "WAIT", model: { MS: 1500 }, user: "alice" });
  await logged(s, /main\( \) waits 1500 ms/);              // alice's main( ) is waiting
  const t0 = Date.now();
  const bob = await post(s.url, { app: "ZCL_JS_HELLO", id: hello, event: "GO", model: { NAME: "bob" }, user: "bob" });
  assert.equal(bob.status, 200, bob.text.slice(0, 300));
  assert.equal(action(bob)?.[2], "Hello bob");
  assert.ok(Date.now() - t0 < 1000, `bob was answered while alice's main( ) waited, not after (${Date.now() - t0} ms)`);
  const alice = await waiting;
  assert.equal(alice.status, 200, alice.text.slice(0, 300));
  assert.deepEqual(action(alice)?.slice(0, 3), ["MESSAGE_TOAST", "show", "waited 1500"]);
});

test("client.raw after an await of main( ) calls the framework in its own roundtrip", async () => {
  const id = await start("ZCL_JS_RAW", "alice");
  const r = await post(s.url, { app: "ZCL_JS_RAW", id, event: "AFTER_AWAIT", user: "alice" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.deepEqual(action(r)?.slice(0, 3), ["MESSAGE_TOAST", "show", "via raw"]);
});

test("client.raw of a roundtrip that is over is refused", async () => {
  const id = await start("ZCL_JS_RAW", "alice");
  const kept = await post(s.url, { app: "ZCL_JS_RAW", id, event: "KEEP", user: "alice" });
  assert.equal(kept.status, 200, kept.text.slice(0, 300));
  const r = await post(s.url, { app: "ZCL_JS_RAW", id: kept.json.S_FRONT.ID, event: "STALE", user: "alice" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.match(action(r)?.[2] ?? "", /client\.raw\.z2ui5_if_client\$message_toast_display\( \): the roundtrip of this main\( \) is over/);
});

test("a full instance rejects before dispatch and accepts again after the slow request", async () => {
  const { boot } = await import("./server.mjs");
  const child = await boot("capacity", { env: { CDS_REQUIRES_CAP2UI5: JSON.stringify({ max_in_flight: 1 }) } });
  try {
    const app = "ZCL_JS_SLOW", user = "alice";
    const first = await post(child.url, { app, user });
    const slow = post(child.url, { app, user, id: first.json.S_FRONT.ID, event: "WAIT", model: { MS: 1200 } });
    await logged(child, /main\( \) waits 1200 ms/);
    const busy = await post(child.url, { app, user: "bob" });
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get("retry-after"), "1");
    assert.equal((await slow).status, 200);
    assert.equal((await post(child.url, { app, user: "bob" })).status, 200);
  } finally { child.kill(); }
});

test("a queue deadline rejects without running the waiting request", async () => {
  const { boot } = await import("./server.mjs");
  const child = await boot("deadline", { env: {
    CDS_REQUIRES_CAP2UI5: JSON.stringify({ queue_timeout: 100 }),
    CDS_REQUIRES_DB_POOL_MAX: "1",
  } });
  try {
    const app = "ZCL_JS_SLOW", user = "alice";
    const first = await post(child.url, { app, user });
    const slow = post(child.url, { app, user, id: first.json.S_FRONT.ID, event: "WAIT", model: { MS: 1200 } });
    await logged(child, /main\( \) waits 1200 ms/);
    const busy = await post(child.url, { app, user: "bob" });
    assert.equal(busy.status, 503);
    assert.equal(busy.headers.get("retry-after"), "1");
    assert.equal((await slow).status, 200);
    assert.equal((await post(child.url, { app, user: "bob" })).status, 200);
  } finally { child.kill(); }
});

test("admission preserves FIFO and releases a database slot even after rollback", async () => {
  const { capacity } = require("@cap2ui5/cds-plugin/lib/capacity");
  const run = capacity(3);
  const started = [];
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const a = run(async () => { started.push(1); await gate; throw new Error("rollback"); });
  const b = run(async () => { started.push(2); await gate; });
  const c = run(() => started.push(3));
  const d = run(() => started.push(4));
  assert.deepEqual(started, [1, 2]);
  release();
  await Promise.all([assert.rejects(a, /rollback/), b, c, d]);
  assert.deepEqual(started, [1, 2, 3, 4]);
});

test("require_overlap refuses a serial runtime at startup", async () => {
  if (givesTurn()) return;
  const { boot } = await import("./server.mjs");
  await assert.rejects(async () => {
    const child = await boot("strict overlap", { env: { CDS_REQUIRES_CAP2UI5_REQUIRE__OVERLAP: "true" } });
    child.kill();
  }, /runtime adapter v1 requires outside/);
});
