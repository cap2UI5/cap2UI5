import { URL } from "node:url";
// What two apps hand each other, and what the frontend hands every app:
// client.nav_app_call( ) with preset fields, nav_app_leave( { r_data } ) read
// as client.get( ).r_event_data, client->get( ) as client.get( ), and the link
// to the app state. The fixture is srv/apps/handover.js.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { action, post, serve, stateHash } from "./server.mjs";

const APP = "ZCL_JS_HANDOVER";
const FORM = "ZCL_JS_HANDOVER_FORM";
const s = serve();
const P = (o) => post(s.url, { user: "alice", ...o });

test("nav_app_call( ) presets the called app's fields, over its own initial values", async () => {
  const start = await P({ app: APP });
  const form = await P({ app: APP, id: start.json.S_FRONT.ID, event: "EDIT" });
  assert.equal(form.status, 200, form.text.slice(0, 300));
  assert.equal(form.json.S_FRONT.APP, FORM);
  // mode is preset as well - the title says so - but the form binds only
  // product and quantity, so only they are on the wire
  assert.deepEqual(form.json.MODEL, { PRODUCT: "Notebook", QUANTITY: 2 });
  assert.match(form.text, /cap2UI5 - handover, form \(edit\)/);
});

test("nav_app_leave( { r_data } ) arrives typed, as get( ).r_event_data, with the event it names", async () => {
  const start = await P({ app: APP });
  const form = await P({ app: APP, id: start.json.S_FRONT.ID, event: "EDIT" });
  // the user changes the quantity before confirming
  const back = await P({ app: FORM, id: form.json.S_FRONT.ID, event: "CONFIRM",
    model: { PRODUCT: "Notebook", QUANTITY: 5, MODE: "edit" } });
  assert.equal(back.status, 200, back.text.slice(0, 300));
  assert.equal(back.json.S_FRONT.APP, APP);
  assert.deepEqual(back.json.MODEL.RESULT, { PRODUCT: "Notebook", QUANTITY: 5 });
  assert.equal(back.json.MODEL.RETURNED, "CONFIRMED");
});

test("client.get( ) is client->get( ) as plain values, and app_state_get_href( ) the link to this state", async () => {
  const start = await P({ app: APP });
  const info = await P({ app: APP, id: start.json.S_FRONT.ID, event: "INFO" });
  assert.equal(info.status, 200, info.text.slice(0, 300));
  assert.equal(info.json.MODEL.WHERE, "/rest/root/z2ui5|draft|INFO");
  assert.equal(info.json.MODEL.LINK, "http://127.0.0.1/rest/root/z2ui5" + stateHash(APP, info.json.S_FRONT.ID));
});

test("a field the called app does not have is refused, naming the ones it has", async () => {
  const start = await P({ app: APP });
  const wrong = await P({ app: APP, id: start.json.S_FRONT.ID, event: "WRONG" });
  // the caller gets a 500 with a correlation id, the log the reason
  assert.equal(wrong.status, 500);
  assert.match(s.out(), /nope is not a field of ZCL_JS_HANDOVER_FORM - known: product, quantity, mode/);
  // made after main( ) returned - and named by the line of main( ) that asked for it
  assert.match(s.out(), /made by main\( \) at .*srv[\\/]apps[\\/]handover\.js:\d+:\d+/);
});

test("a framework call main( ) started before it waited is answered in its own roundtrip", async () => {
  const start = await P({ app: APP });
  const r = await P({ app: APP, id: start.json.S_FRONT.ID, event: "LINK_EARLY" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.equal(new URL(r.json.MODEL.LINK).hash, stateHash(APP, r.json.S_FRONT.ID));
});

test("app_state_get_href( ) is asynchronous - unawaited, it says so instead of writing [object Promise]", async () => {
  const start = await P({ app: APP });
  const r = await P({ app: APP, id: start.json.S_FRONT.ID, event: "LINK_UNAWAITED" });
  assert.equal(r.status, 500);
  assert.match(s.out(), /client\.app_state_get_href\( \) is asynchronous - what it answers is a Promise: await client\.app_state_get_href\( \)(\n\s+at .*)*?\n\s+at .*srv[\\/]apps[\\/]handover\.js:\d+/);
});

test("get_app( id ) reaches the caller: fields written to it arrive, as in abap2UI5's sample 025", async () => {
  const start = await P({ app: APP });
  const form = await P({ app: APP, id: start.json.S_FRONT.ID, event: "EDIT" });
  const back = await P({ app: FORM, id: form.json.S_FRONT.ID, event: "BACK_WITH_EVENT" });
  assert.equal(back.status, 200, back.text.slice(0, 300));
  assert.equal(back.json.S_FRONT.APP, APP, "nav_app_leave( app_back ) handed the screen to the caller");
  assert.equal(back.json.MODEL.RETURNED, "FORM_LEFT: Notebook",
    "the field the form set arrived, and get_app_prev( ) read the form");
  assert.equal(back.json.MODEL.BACKEND_EVENT, "", "and the caller cleared it again");
});

test("what await get_app( id ) answers is read as well as written", async () => {
  const start = await P({ app: APP });
  const info = await P({ app: APP, id: start.json.S_FRONT.ID, event: "INFO" });
  const form = await P({ app: APP, id: info.json.S_FRONT.ID, event: "EDIT" });
  const read = await P({ app: FORM, id: form.json.S_FRONT.ID, event: "READ_BACK" });
  assert.equal(read.status, 200, read.text.slice(0, 300));
  assert.deepEqual(action(read)?.slice(0, 3), ["MESSAGE_TOAST", "show", "the caller holds /rest/root/z2ui5|draft|INFO and no event"]);
});

test("get_app( id ) unawaited is refused where it is written, naming the await", async () => {
  const start = await P({ app: APP });
  const form = await P({ app: APP, id: start.json.S_FRONT.ID, event: "EDIT" });
  const r = await P({ app: FORM, id: form.json.S_FRONT.ID, event: "BACK_UNAWAITED" });
  assert.equal(r.status, 500);
  assert.match(s.out(), /client\.get_app\( \w+ \) is asynchronous - what it answers is a Promise: await client\.get_app\( \w+ \)/);
});

test("a synchronous main( ) that starts get_app( id ) is refused once it has finished, naming the await", async () => {
  const { defineApp } = createRequire(import.meta.url)("@cap2ui5/cds-plugin");
  defineApp("ZCL_JS_SYNC_GET_APP", class {
    main(client) {
      if (client.check_on_event("GO")) {
        client.get_app(client.get_event_arg(1));          // cannot be awaited here, and nothing waited for it
        return client.message_toast_display("done");
      }
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Button press="${client._event("GO")}"/></mvc:View>`);
    }
  });
  const start = await P({ app: "ZCL_JS_SYNC_GET_APP" });
  const r = await P({ app: "ZCL_JS_SYNC_GET_APP", id: start.json.S_FRONT.ID, event: "GO", args: [start.json.S_FRONT.ID] });
  assert.equal(r.status, 500);
  assert.match(s.out(), /client\.get_app\( \w+ \) is asynchronous and this main\( \) is not - declare async main\( \) and await client\.get_app\( \w+ \)/);
});

test("an async main( ) that throws while a framework call it started waits on the database stops nothing", async () => {
  const { defineApp } = createRequire(import.meta.url)("@cap2ui5/cds-plugin");
  const cds = createRequire(import.meta.url)("@sap/cds");
  const unhandled = [];
  const seen = (e) => unhandled.push(e);
  process.prependListener("unhandledRejection", seen);
  defineApp("ZCL_JS_ASYNC_THROWS", class {
    async main(client) {
      if (client.check_on_event("GO")) {
        client.get_app("0123456789ABCDEF0123456789ABCDEF");    // a query, not yet awaited
        throw new Error("the synchronous part of an async main( ) failed");
      }
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Button press="${client._event("GO")}"/></mvc:View>`);
    }
  });
  const start = await P({ app: "ZCL_JS_ASYNC_THROWS" });
  // PostgreSQL's and HANA's latency, which SQLite's synchronous driver does not have
  const run = cds.run;
  cds.run = function (...a) { return new Promise((r) => setTimeout(r, 20)).then(() => run.apply(this, a)); };
  try {
    const r = await P({ app: "ZCL_JS_ASYNC_THROWS", id: start.json.S_FRONT.ID, event: "GO" });
    assert.equal(r.status, 500);
    await new Promise((r) => setTimeout(r, 200));
  } finally {
    cds.run = run;
    process.removeListener("unhandledRejection", seen);
  }
  assert.deepEqual(unhandled.map((e) => e?.message ?? String(e)), [], "cds serve shuts down on an unhandled rejection");
});
