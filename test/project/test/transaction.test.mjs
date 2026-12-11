// A roundtrip is ONE transaction of the project's database: the draft and
// what the app wrote commit together, or not at all - and the browser is
// answered only once the transaction has ended (plugin/lib/answer.js).
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setTimeout as sleep } from "node:timers/promises";
import { after, test } from "node:test";
import cds from "@sap/cds";
import { action, post, serve } from "./server.mjs";

const require = createRequire(import.meta.url);
const { configure } = require("@cap2ui5/cds-plugin/lib/define-app");
const { SELECT } = cds.ql;

const s = serve();
const APP = "ZCL_JS_TX";
const book = (ID) => SELECT.one.from("my.bookshop.Books").where({ ID });
// ids and a user of this run: PostgreSQL (npm run test:postgres) keeps its
// rows between runs, and the other test files write drafts beside these
const ID = 100000 + Math.floor(Math.random() * 1e6) * 10;
const USER = `tx${ID}`;
const drafts = () => SELECT.from("cap2ui5.Drafts").columns("id").where({ owner: USER });

async function start() {
  const r = await post(s.url, { app: APP, user: USER });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  return r.json.S_FRONT.ID;
}

test("what the app wrote and the draft commit together", async () => {
  const id = await start();
  const r = await post(s.url, { app: APP, id, event: "WRITE", model: { ID: ID + 1 }, user: USER });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.deepEqual(action(r)?.slice(0, 3), ["MESSAGE_TOAST", "show", `wrote ${ID + 1}`]);
  assert.ok(await book(ID + 1), "the app's row is there");
  assert.ok((await drafts()).some((d) => d.id === r.json.S_FRONT.ID), "the draft the browser was handed is there");
});

test("an app that throws after it wrote leaves neither its row nor a draft", async () => {
  const id = await start();
  const before = (await drafts()).length;
  const r = await post(s.url, { app: APP, id, event: "WRITE_THEN_THROW", model: { ID: ID + 2 }, user: USER });
  assert.equal(r.status, 500, r.text.slice(0, 300));
  assert.equal(await book(ID + 2), undefined, "the row of a failed roundtrip was rolled back");
  assert.equal((await drafts()).length, before, "and no draft was written for it");

  // the screen the user had still answers
  const again = await post(s.url, { app: APP, id, event: "WRITE", model: { ID: ID + 3 }, user: USER });
  assert.equal(again.status, 200, again.text.slice(0, 300));
});

test("a main( ) given up after the timeout cannot write any more", async () => {
  configure({ timeout: 300 });
  after(() => configure({ timeout: 60000 }));
  const id = await start();
  const r = await post(s.url, { app: APP, id, event: "WRITE_LATE", model: { ID: ID + 4, MS: 600 }, user: USER });
  assert.equal(r.status, 504, r.text.slice(0, 300));
  await sleep(700);                              // past the moment main( ) writes
  assert.equal(await book(ID + 4), undefined, "the write of an abandoned main( ) went nowhere");
});
