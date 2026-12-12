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
import { action, post, serve } from "./server.mjs";

const require = createRequire(import.meta.url);
const { givesTurn } = require("@cap2ui5/cds-plugin/lib/turn");
const SQLITE = (process.env.CDS_REQUIRES_DB_KIND ?? "sqlite") === "sqlite";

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
  await new Promise((r) => setTimeout(r, 100));          // alice's main( ) is waiting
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
