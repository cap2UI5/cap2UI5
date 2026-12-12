// What an app writes, as ABAP keeps it - or refused, naming the field: a
// value the field's type cannot hold is not rounded, blanked or sent as
// something the frontend cannot read. And what an app hands another app -
// get_app( id ), nav_app_call( ), nav_app_leave( { r_data } ) - arrives
// as it was written.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { post, serve } from "./server.mjs";

const require = createRequire(import.meta.url);
const { defineApp, t } = require("@cap2ui5/cds-plugin");
const s = serve();
const P = (o) => post(s.url, { user: "alice", ...o });
const V = (...binds) => `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">${binds.map((b) => `<Text text="${b}"/>`).join("")}</mvc:View>`;

/** an app that writes `value` into the field the event names, and answers its value read back */
function writer(name, fields) {
  defineApp(name, class {
    count = 0;
    ratio = 0.5;
    d = t.date();
    tm = t.time();
    flag = false;
    read = "";
    constructor() { Object.assign(this, fields ?? {}); }
    main(client) {
      if (client.check_on_event("WRITE")) {
        const [field, json] = [client.get_event_arg(1), client.get_event_arg(2)];
        this[field] = JSON.parse(json);
        this.read = JSON.stringify(this[field]);
      }
      client.view_display(V(client._bind("read")));
    }
  });
}

test("a number field takes no NaN or Infinity, and one typed from an integer no fraction - refused with its name", async () => {
  writer("ZCL_JS_CONV_NUM");
  const start = await P({ app: "ZCL_JS_CONV_NUM" });
  const write = (field, value) => P({ app: "ZCL_JS_CONV_NUM", id: start.json.S_FRONT.ID, event: "WRITE",
    args: [field, value] });
  // JSON has no NaN: the app gets it from Number("12,5") - written here through a string the field converts
  let r = await write("count", JSON.stringify("12,5"));
  assert.equal(r.status, 500);
  assert.match(s.out(), /this\.count cannot take "12,5" - it is an ABAP Integer field/);
  r = await write("count", "19.99");
  assert.equal(r.status, 500, "rounded to 20 before");
  assert.match(s.out(), /this\.count cannot take number 19\.99 - its initial value is an integer/);
  r = await write("count", JSON.stringify("12.50"));
  assert.equal(r.status, 500, "a cds.Decimal as PostgreSQL answers it was 13");
  r = await write("ratio", JSON.stringify("x"));
  assert.equal(r.status, 500);
  assert.match(s.out(), /this\.ratio cannot take "x"/);
  r = await write("count", JSON.stringify("42"));
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.equal(r.json.MODEL.READ, "42", "a number in a string is still a number");
  r = await write("ratio", "0.25");
  assert.equal(r.json.MODEL.READ, "0.25");
});

test("an abap_bool takes true and false, and ABAP's own \"X\" and \" \" - \" \" is no longer true", async () => {
  writer("ZCL_JS_CONV_BOOL");
  const start = await P({ app: "ZCL_JS_CONV_BOOL" });
  const write = (value) => P({ app: "ZCL_JS_CONV_BOOL", id: start.json.S_FRONT.ID, event: "WRITE", args: ["flag", value] });
  assert.equal((await write(JSON.stringify(" "))).json.MODEL.READ, "false");
  assert.equal((await write(JSON.stringify("X"))).json.MODEL.READ, "true");
  assert.equal((await write("0")).json.MODEL.READ, "false");
  const r = await write(JSON.stringify("false"));
  assert.equal(r.status, 500, "a string that is no flag");
  assert.match(s.out(), /this\.flag cannot take "false" - an abap_bool takes true or false/);
});

test("\"\" into a t.date( ) or t.time( ) is the initial value, as null is - not eight blanks", async () => {
  writer("ZCL_JS_CONV_DATE");
  const start = await P({ app: "ZCL_JS_CONV_DATE" });
  const write = (field, value) => P({ app: "ZCL_JS_CONV_DATE", id: start.json.S_FRONT.ID, event: "WRITE", args: [field, value] });
  assert.equal((await write("d", '"2026-12-12"')).json.MODEL.READ, '"20261212"');
  assert.equal((await write("d", '""')).json.MODEL.READ, '"00000000"');
  assert.equal((await write("tm", '""')).json.MODEL.READ, '"000000"');
});

test("t.table( ) of a scalar, and two keys that are one ABAP component, are refused at the declaration", () => {
  assert.throws(() => t.table(""), /t\.table\( \) takes one row, an object/);
  assert.throws(() => t.table({ a: 1, A: 2 }), /A and a are one ABAP component, a/);
});

test("a null parameter is a parameter not given - not the text \"null\"", async () => {
  defineApp("ZCL_JS_CONV_NULL", class {
    main(client) {
      client.message_box_display({ text: "hi", title: null });
    }
  });
  const r = await P({ app: "ZCL_JS_CONV_NULL" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.doesNotMatch(r.text, /"null"/);
});

test("get_app( id ): what is changed in place reaches the app; nav_app_call( new App( ) ) runs its initializers", async () => {
  const Other = defineApp("ZCL_JS_CONV_OTHER", class {
    title = "hello";
    rows = [{ id: 1 }];
    main(client) {
      if (client.check_on_navigated()) client.view_display(V(client._bind("title"), client._bind("rows")));
    }
  });
  defineApp("ZCL_JS_CONV_CALLER", class {
    rows = t.table({ id: 0 });
    note = "";
    st = { x: "" };
    main(client) {
      if (client.check_on_event("INST")) return client.nav_app_call(new Other());
      if (client.check_on_event("INST_SET")) {
        const o = new Other();
        o.title = "preset";
        return client.nav_app_call(o);
      }
      if (client.check_on_event("CALL")) return client.nav_app_call("ZCL_JS_CONV_CALLED");
      if (client.check_on_navigated()) client.view_display(V(client._bind("rows"), client._bind("note"), client._bind("st")));
    }
  });
  defineApp("ZCL_JS_CONV_CALLED", class {
    x = "";
    async main(client) {
      if (client.check_on_event("BACK")) {
        const a = await client.get_app(client.get().s_draft.id_prev_app_stack);
        a.rows.push({ id: 9 });
        a.st.x = "nested";
        a.note = "top";
        return client.nav_app_leave(a);
      }
      if (client.check_on_event("PICKED")) return client.nav_app_leave({ event: "PICKED", r_data: [] });
      if (client.check_on_navigated()) client.view_display(V(client._bind("x")));
    }
  });
  const ok = (r) => { assert.equal(r.status, 200, r.text.slice(0, 300)); return r; };
  const start = ok(await P({ app: "ZCL_JS_CONV_CALLER" }));
  const inst = ok(await P({ app: "ZCL_JS_CONV_CALLER", id: start.json.S_FRONT.ID, event: "INST" }));
  assert.deepEqual(inst.json.MODEL, { TITLE: "hello", ROWS: [{ ID: 1 }] }, "as by name - the initializers ran");
  const set = ok(await P({ app: "ZCL_JS_CONV_CALLER", id: start.json.S_FRONT.ID, event: "INST_SET" }));
  assert.equal(set.json.MODEL.TITLE, "preset", "a field written on the instance is a preset");

  const called = ok(await P({ app: "ZCL_JS_CONV_CALLER", id: start.json.S_FRONT.ID, event: "CALL" }));
  const back = ok(await P({ app: "ZCL_JS_CONV_CALLED", id: called.json.S_FRONT.ID, event: "BACK" }));
  assert.deepEqual(back.json.MODEL, { ROWS: [{ ID: 9 }], NOTE: "top", ST: { X: "nested" } },
    "the push and the nested write were lost before; only the top-level assignment arrived");

  const called2 = ok(await P({ app: "ZCL_JS_CONV_CALLER", id: start.json.S_FRONT.ID, event: "CALL" }));
  ok(await P({ app: "ZCL_JS_CONV_CALLED", id: called2.json.S_FRONT.ID, event: "PICKED" }));
});

test("a structure preset into an ABAP app's attribute goes by component name, not position", async () => {
  await P({ app: "ZCL_JS_HELLO" });                              // the runtime is booted
  const { presetFields } = require("@cap2ui5/cds-plugin/lib/app/client.js");
  const { toPlain } = require("@cap2ui5/cds-plugin/lib/app/types.js");
  const app = await new abap.Classes["Z2UI5_CL_UI5_APP_START"]().constructor_();
  presetFields(app, { ms_home: { classname: "ZCL_X", url: "http://u" } }, "test");
  const home = toPlain(app.ms_home);
  assert.equal(home.classname, "ZCL_X");
  assert.equal(home.url, "http://u");
  assert.throws(() => presetFields(app, { ms_home: { nope: 1 } }, "test"), /has no component nope/);
});

test("r_data with a list of scalars inside - { ids: [] } - is a table of strings, not refused", async () => {
  await P({ app: "ZCL_JS_HELLO" });                              // the runtime is booted
  const { boxOf, toPlain } = require("@cap2ui5/cds-plugin/lib/app/types.js");
  const round = (v) => toPlain(boxOf(v, "r_data"));
  assert.deepEqual(round({ ids: [] }), { ids: [] });
  assert.deepEqual(round({ ids: [1, 2], names: ["a"], rows: [{ tags: [] }, { tags: ["x"] }] }),
    { ids: [1, 2], names: ["a"], rows: [{ tags: [] }, { tags: ["x"] }] });
  assert.deepEqual(round([{ a: 1, ids: ["7"] }]), [{ a: 1, ids: ["7"] }]);
  const self = { a: 1 };
  self.self = self;
  assert.throws(() => boxOf(self, "r_data"), /nested more than 8 levels deep/, "a cycle is still named, not a stack overflow");
  assert.throws(() => boxOf({ n: null }, "r_data"), /r_data\.n has no ABAP type/);
});
