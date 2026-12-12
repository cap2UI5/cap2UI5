// The user exit, over the wire.
//
// This is the extension point that decides the Content-Security-Policy, the
// security headers, the UI5 bootstrap URL, the theme, the draft expiry and the
// CSRF gate - so "is it reachable at all" is a security question, not a
// convenience one. Under the transpiled runtime it was NOT: upstream finds the
// exit by asking the class repository which classes implement
// Z2UI5_IF_UI5_EXIT, open-abap has no such repository, the lookup raises, and
// the CATCH cx_root around it turns that into "no exit configured". Measured
// before defineExit( ) existed: get_user_exit_class( ) answered the empty
// string with an exit class registered in abap.Classes.
//
// srv/apps/exit.js is the project's exit; these are its effects. That it is
// installed once, before the server listens, is a matter of the start and is
// checked where the start is: start.test.mjs.
import assert from "node:assert/strict";
import { test } from "node:test";
import cds from "@sap/cds";
import { SQLITE, post, serve } from "./server.mjs";


const AUTH = { Authorization: "Basic " + Buffer.from("alice:").toString("base64") };
const { SELECT, INSERT, DELETE } = cds.ql;            // cds.ql, not SQL text: the suite also runs on PostgreSQL
const s = serve();

const page = (app) => fetch(`${s.url}?app_start=${app}`, { headers: AUTH });

test("onPage changes what the bootstrap page carries", async () => {
  const r = await page("ZCL_JS_BOOKS");
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.ok(html.includes("sap_horizon_dark"), "the exit's theme is not on the page");
});

test("the context is per request: the same exit answers differently per app", async () => {
  const html = await (await page("ZCL_JS_HELLO")).text();
  assert.ok(!html.includes("sap_horizon_dark"), "ZCL_JS_HELLO should have got the light theme");
  assert.ok(html.includes("sap_horizon"), "no theme at all on the page");
});

test("a header the exit ADDS rides along with the ones it did not touch - appended and edited in place", async () => {
  // cfg.t_security_header.push( … ) and an entry changed in place were
  // dropped without a word: the hook got a shallow copy, so the array it
  // changed was the very one its result was compared against, and "nothing
  // changed" was the answer
  const r = await page("ZCL_JS_BOOKS");
  assert.equal(r.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  // the framework's own defaults are still there - the exit appended, and the
  // wrapper writes back only what changed
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  assert.equal(r.headers.get("x-frame-options"), "SAMEORIGIN");
});

test("the security headers are on the roundtrip response too, not only the page", async () => {
  const r = await fetch(s.url, {
    method: "POST",
    headers: { ...AUTH, "Content-Type": "application/json" },
    body: JSON.stringify({ value: { S_FRONT: { ID: "", APP: "ZCL_JS_HELLO", EVENT: "", T_EVENT_ARG: [],
      ORIGIN: "http://127.0.0.1", PATHNAME: "/rest/root/z2ui5", SEARCH: "?app_start=ZCL_JS_HELLO",
      HASH: "", CONFIG: {} }, XX: {}, MODEL: {} } }),
  });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("strict-transport-security"), "max-age=31536000; includeSubDomains");
});

test("what the exit did NOT change keeps the framework's default - CSRF stays armed", async () => {
  const r = await fetch(s.url, {
    method: "POST",
    headers: { ...AUTH, "Content-Type": "application/json", Origin: "https://evil.example" },
    body: JSON.stringify({ value: { S_FRONT: { ID: "", APP: "ZCL_JS_HELLO", EVENT: "", T_EVENT_ARG: [],
      ORIGIN: "https://evil.example", PATHNAME: "/rest/root/z2ui5", SEARCH: "", HASH: "", CONFIG: {} },
      XX: {}, MODEL: {} } }),
  });
  assert.equal(r.status, 403, "a cross-origin POST was accepted");
});

test("the apps still run with an exit installed", async () => {
  const r = await post(s.url, { app: "ZCL_JS_HELLO", user: "alice" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
});

// The cleanup deletes rows on the clock the exit sets, not on a hard-coded
// one. It used to be hard-coded at 4 hours: with this project's exit asking
// for 24, the framework would have RESUMED a 20-hour-old draft that the
// cleanup had already deleted. Rather than wait 4 hours, the test plants two
// rows with an old createdAt and watches which side of the line each falls on.
// On SQLite only: on PostgreSQL every test file shares the database, and an app
// start of a project without this exit (add.test.mjs, start.test.mjs) cleans
// up on 4 hours - deleting the 6-hour-old row under test. What is tested, the
// clock the cleanup reads, does not depend on the database.
test("cleanup follows the exit's draft_exp_time_in_hours, not a fixed 4 hours",
  { skip: !SQLITE && "PostgreSQL: the database is shared with projects that clean up on 4 hours" }, async () => {
  await cds.connect.to("db");
  const hoursAgo = (h) => new Date(Date.now() - h * 3600 * 1000).toISOString();
  const expired = "T".repeat(32);          // 30h old: past a 24h expiry
  const alive = "U".repeat(32);            //  6h old: past 4h, inside 24h

  await cds.run(DELETE.from("cap2ui5.Drafts").where({ id: { in: [expired, alive] } }));
  await cds.run(INSERT.into("cap2ui5.Drafts").entries(
    { id: expired, owner: "alice", createdAt: hoursAgo(30), data: "{}" },
    { id: alive, owner: "alice", createdAt: hoursAgo(6), data: "{}" }));

  // an app start runs cleanup( )
  await post(s.url, { app: "ZCL_JS_HELLO", user: "alice" });
  await new Promise((r) => setTimeout(r, 500));

  const left = (await cds.run(SELECT.from("cap2ui5.Drafts").columns("id").where({ id: { in: [expired, alive] } })))
    .map((r) => r.id);
  assert.ok(!left.includes(expired), "a 30-hour-old draft survived a 24-hour expiry");
  assert.ok(left.includes(alive), "a 6-hour-old draft was deleted - the cleanup is still on 4 hours");
});

test("a hook that throws refuses the page, rather than serve it without the headers the exit sets", async () => {
  const r = await page("ZCL_JS_EXIT_FAILS");
  assert.equal(r.status, 500);
  assert.match(s.out(), /user exit onPage failed - the request is refused[^\n]*the configuration service did not answer/);
  assert.equal((await page("ZCL_JS_BOOKS")).status, 200, "the next page is served as before");
});
