// Navigation, popups and event arguments.
//
// The assertion that matters most is the last one in the round trip: when the
// called app leaves, the CALLER must re-render. That is the bug
// z2ui5_if_client's own ABAP Doc calls the most common way to end up with a
// screen that does not refresh, and it is invisible without navigation - which
// is why it could not be tested before this slice existed.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { post, serve, viewXml, views } from "./server.mjs";

const { defineApp } = createRequire(import.meta.url)("@cap2ui5/cds-plugin");

const s = serve();

const P = (o) => post(s.url, { user: "alice", ...o });
/** The view XML the response displays into a slot, or undefined. */
const slot = viewXml;
const destroys = (r, name) => views(r)[name]?.DESTROY === true;

test("a popup opens into the POPUP slot and closes again", async () => {
  const start = await P({ app: "ZCL_JS_PICK" });
  assert.equal(start.status, 200, start.text.slice(0, 300));
  assert.match(slot(start, "MAIN") ?? "", /cap2UI5 - pick/);
  assert.equal(slot(start, "POPUP"), undefined, "nothing opens a popup on the start");

  const help = await P({ app: "ZCL_JS_PICK", id: start.json.S_FRONT.ID, event: "HELP" });
  assert.match(slot(help, "POPUP") ?? "", /<Dialog title="Help">/);
  assert.equal(slot(help, "MAIN"), undefined, "a popup does not re-render the main view");

  const close = await P({ app: "ZCL_JS_PICK", id: help.json.S_FRONT.ID, event: "HELP_CLOSE" });
  assert.ok(destroys(close, "POPUP"), "POPUP is destroyed");
});

test("a nested view renders into a control of the main view and clears again", async () => {
  const start = await P({ app: "ZCL_JS_PICK" });
  const open = await P({ app: "ZCL_JS_PICK", id: start.json.S_FRONT.ID, event: "DETAIL" });
  assert.equal(open.status, 200, open.text.slice(0, 300));
  const nest = views(open).NEST;
  assert.ok(nest?.XML, `no NEST display; got ${JSON.stringify(views(open)).slice(0, 300)}`);
  assert.match(nest.XML, /chosen so far/);
  // the anchor and both mutators travel with it - without the clear mutator
  // every call would add one more fragment
  const wire = JSON.stringify(nest);
  for (const part of ["slot", "addContent", "removeAllContent"]) {
    assert.ok(wire.includes(part), `the nest display does not carry ${part}: ${wire.slice(0, 300)}`);
  }
  assert.equal(slot(open, "MAIN"), undefined, "a nested view does not re-render the main view");

  const hide = await P({ app: "ZCL_JS_PICK", id: open.json.S_FRONT.ID, event: "DETAIL_HIDE" });
  assert.ok(destroys(hide, "NEST"), `NEST is destroyed; got ${JSON.stringify(views(hide)).slice(0, 200)}`);
});

test("nav_app_call( ) hands the screen over, nav_app_leave( ) hands it back with the result", async () => {
  const start = await P({ app: "ZCL_JS_PICK" });
  assert.deepEqual(start.json.MODEL, { CHOSEN: "", PICKS: 0 });

  // --- into the called app
  const picker = await P({ app: "ZCL_JS_PICK", id: start.json.S_FRONT.ID, event: "CHOOSE" });
  assert.equal(picker.status, 200, picker.text.slice(0, 300));
  assert.equal(picker.json.MODEL, undefined,
    "the called app's model is on the wire - which is none, as it binds no field; the caller's is not");
  assert.match(slot(picker, "MAIN") ?? "", /cap2UI5 - pick one/);

  // The two buttons fire ONE event and are told apart by the argument they
  // carry. Asserting it HERE and not only in the browser is the point: this
  // test hand-feeds T_EVENT_ARG, so without this line it would keep passing
  // while the real frontend sent nothing and the colour came back empty -
  // which is exactly how the browser test caught it the first time.
  const press = (slot(picker, "MAIN") ?? "").match(/press="[^"]*"/g) ?? [];
  assert.deepEqual(press, [`press=".eB(['TAKE'], 'red')"`, `press=".eB(['TAKE'], 'blue')"`],
    "each button must carry its own colour as an event argument");

  // --- and back, carrying what it produced
  const back = await P({ app: "ZCL_JS_PICK_ONE", id: picker.json.S_FRONT.ID, event: "TAKE", args: ["red"] });
  assert.equal(back.status, 200, back.text.slice(0, 300));
  assert.deepEqual(back.json.MODEL, { CHOSEN: "red", PICKS: 1 },
    "get_event_arg( 1 ) reached the picker and get_app_prev( ) carried its state home");

  // THE regression: the caller renders again on the way back. check_on_init( ) is
  // false on this roundtrip, so an app gated on it would leave the picker's
  // screen standing and report nothing.
  assert.match(slot(back, "MAIN") ?? "", /cap2UI5 - pick/,
    "the caller must re-render when a called app leaves (check_on_navigated, not check_on_init)");

  // --- twice, because a stack that works once may not unwind twice
  const again = await P({ app: "ZCL_JS_PICK", id: back.json.S_FRONT.ID, event: "CHOOSE" });
  const back2 = await P({ app: "ZCL_JS_PICK_ONE", id: again.json.S_FRONT.ID, event: "TAKE", args: ["blue"] });
  assert.deepEqual(back2.json.MODEL, { CHOSEN: "blue", PICKS: 2 });
});

test("a name the client no longer answers to throws an error that names the replacement", async () => {
  // srv/apps/retired-probe.js calls each one inside main( ) and keeps what it
  // threw in its own state, so the wire carries the answer.
  const r = await P({ app: "ZCL_JS_RETIRED" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  const thrown = Object.fromEntries(r.json.MODEL.ERRORS.map((e) => [e.PROBE, e.MESSAGE]));
  const expect = {
    // cap2ui5 0.1.0's names: gone, and each says what z2ui5_if_client calls it
    isDisplay: /client\.isDisplay is gone .* use client\.check_on_navigated\( \)/,
    bind: /client\.bind is gone .* use client\._bind\( name \)/,
    // gone before 0.1.0: isInitial named check_on_navigated( ) and read like check_on_init( )
    isInitial: /client\.check_on_navigated\( \) to render and client\.check_on_init\( \) to seed state once/,
    modelUpdate: /drop it - changed bound data is pushed to the view on its own/,
    // z2ui5_if_client's own no-op, which left the interface with abap2UI5
    // 1.151.0 - and so left the client: a call fails as it fails to compile in ABAP
    view_model_update: /view_model_update is not a function/,
    // the wired twin of follow_up_action( ), gone with abap2UI5 1.152.0
    _event_client: /_event_client is not a function/,
    // the windowed table, which upstream removed after 1.152.0 (abap2UI5#3160):
    // gone from the client on every runtime, the pinned one that still
    // declares it included - see NOT_WIRED below
    window_bind_tab: /window_bind_tab is not a function/,
    // refused: what it needs, the CAP host does not give
    set_session_stateful: /client\.set_session_stateful\( \) is not supported by cap2UI5/,
  };
  assert.deepEqual(Object.keys(thrown), Object.keys(expect));
  for (const [probe, re] of Object.entries(expect)) {
    assert.match(thrown[probe], re, `${probe}: ${thrown[probe] || "(did not throw)"}`);
  }
});

test("the client is z2ui5_if_client by name: every method and constant of it, and nothing else", async () => {
  // srv/apps/retired-probe.js keeps the client's own names in a field
  const r = await P({ app: "ZCL_JS_CLIENT_NAMES" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  const names = (kind) => r.json.MODEL.NAMES.filter((n) => n.KIND === kind).map((n) => n.NAME).sort();

  // the runtime is booted in this process: the interface itself says what to expect
  const IF = abap.Classes["Z2UI5_IF_CLIENT"];
  const declared = Object.keys(IF.METHODS).map((m) => m.toLowerCase());

  // THE ONE EXCEPTION, in the direction "a method of the interface the client
  // lacks": window_bind_tab( ). abap2UI5 removed the windowed table from its
  // main after 1.152.0 (abap2UI5#3160), and the client stopped offering it
  // then - while the runtime the plugin pins, 1.152.0, still declares it.
  // The suite runs on that runtime and on one built from upstream's main
  // (ci.yml), so the name is taken out of what the interface declares where
  // it is declared, and nothing is taken out where it is not.
  //
  // It is void once the pin is a release after 1.152.0: no runtime the plugin
  // serves declares the method then. The assertion below fails with the pin
  // bump and names what to delete - an exception nobody has to remember.
  const NOT_WIRED = { window_bind_tab: "1.152.0" };     // the method -> the last release that declares it
  // CI substitutes the upstream build in the workspace manifest. Retire
  // compatibility code only when the committed dependency actually changes.
  const pin = process.env.CAP2UI5_RELEASE_PIN ?? createRequire(import.meta.url)("@cap2ui5/cds-plugin/package.json").dependencies["@abap2ui5/node-runtime"];
  assert.match(pin, /^\d+\.\d+\.\d+$/, "the plugin pins ONE runtime version - the exception below is decided by it");
  const after = (a, b) => a.localeCompare(b, undefined, { numeric: true }) > 0;
  const stale = Object.entries(NOT_WIRED).filter(([, last]) => after(pin, last)).map(([m]) => m);
  assert.deepEqual(stale, [],
    `the plugin pins @abap2ui5/node-runtime ${pin}, which no longer declares ${stale.join(", ")}: delete the entry from ` +
    `NOT_WIRED here and the same one in abap2js/lib/abap2js.js - the interface says it by itself now`);

  assert.deepEqual(names("function"), declared.filter((m) => !Object.hasOwn(NOT_WIRED, m)).sort(),
    "a method of z2ui5_if_client the client lacks, or one the interface does not have");
  const constants = Object.keys(IF).filter((k) => k.startsWith("z2ui5_if_client$")).map((k) => k.slice(16));
  assert.deepEqual(names("object"), [...constants, "raw"].sort(),
    "the constants are the interface's - and raw, the transpiled client itself");
});

test("view_display( ) takes upstream's page transition where the runtime has it, and refuses it where not", async () => {
  // abap2UI5 added cs_transition and view_display( transition transition_back )
  // after 1.145.0. The client reads the constant groups from the runtime and
  // wires the parameters; a runtime that does not declare them gets a call
  // that sets them refused - its transpiled method would drop them unseen.
  // The suite runs on both: the pinned runtime and upstream's main in CI.
  const has = Boolean(abap.Classes["Z2UI5_IF_CLIENT"]["z2ui5_if_client$cs_transition"]);
  defineApp("ZCL_JS_TRANSITION", class {
    refused = "";
    main(client) {
      if (!client.check_on_navigated()) return;
      const xml = `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Text text="${client._bind("refused")}"/></mvc:View>`;
      try {
        client.view_display({ val: xml, transition: has ? client.cs_transition.slide : "slide", transition_back: true });
      } catch (e) {
        this.refused = e.message;
        client.view_display(xml);
      }
    }
  });
  const r = await P({ app: "ZCL_JS_TRANSITION" });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  const display = views(r).MAIN;
  assert.ok(display?.XML, "no MAIN display");
  if (has) {
    assert.equal(r.json.MODEL.REFUSED, "");
    assert.equal(display.OPT?.transition, "slide", JSON.stringify(display.OPT));
    assert.equal(display.OPT?.transitionBack, true, JSON.stringify(display.OPT));
  } else {
    assert.match(r.json.MODEL.REFUSED, /^client\.view_display\( \): no parameter "transition" - .* the abap2UI5 runtime this project runs on \(@abap2ui5\/node-runtime [\d.]+\)$/);
    assert.equal(JSON.stringify(display).includes("transition"), false, "a transition reached the wire");
  }
});

test("get_event_arg( ) reaches every argument the event carried - the ninth as well as the first", async () => {
  // the first eight were fetched up front, one framework call each, and a ninth was refused - a limit
  // z2ui5_if_client=>get_event_arg( ) does not have: the whole list is get( )-t_event_arg, row v of it
  const args = Array.from({ length: 10 }, (_, i) => `a${i + 1}`);
  defineApp("ZCL_JS_ARGS", class {
    got = "";
    main(client) {
      if (client.check_on_event("TAKE")) {
        this.got = [1, 8, 9, 10, 11].map((i) => client.get_event_arg(i)).join("|");
        this.got += ` ${client.get().t_event_arg.length}`;
        try { client.get_event_arg(0); } catch (e) { this.got += ` ${e.message}`; }
      } else if (client.check_on_navigated()) {
        client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">` +
          `<Button press="${client._event({ val: "TAKE", t_arg: args })}"/><Text text="${client._bind("got")}"/></mvc:View>`);
      }
    }
  });
  const start = await P({ app: "ZCL_JS_ARGS" });
  assert.equal(start.status, 200, start.text.slice(0, 300));
  assert.match(slot(start, "MAIN") ?? "", /press="\.eB\(\['TAKE'\], 'a1', .*'a9', 'a10'\)"/, "the wire carries all ten");
  const took = await P({ app: "ZCL_JS_ARGS", id: start.json.S_FRONT.ID, event: "TAKE", args });
  assert.equal(took.status, 200, took.text.slice(0, 300));
  assert.equal(took.json.MODEL.GOT, "a1|a8|a9|a10| 10 client.get_event_arg( 0 ): v is the position of the argument, 1-based");
});

test("the navigation and timer methods of abap2UI5 1.151.0: a tag that comes back, a pending navigation, start parameters, the timer", async () => {
  defineApp("ZCL_JS_NAV51_SUB", class {
    main(client) {
      if (client.check_on_event("LEAVE")) return client.nav_app_leave();
      if (client.check_on_navigated()) client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Text text="sub"/></mvc:View>`);
    }
  });
  defineApp("ZCL_JS_NAV51", class {
    state = "";
    pending = "";
    main(client) {
      if (client.check_on_init()) this.state = `start lgn=${client.get_start_param("LGN")} none=${client.get_start_param("none")}`;
      if (client.check_on_nav_back()) this.state = `back tag=${client.get_nav_tag()}`;
      if (client.check_on_event("CALL")) {
        const before = client.check_nav_pending();
        client.nav_app_call({ app: "ZCL_JS_NAV51_SUB", tag: "detail" });
        this.pending = `${before}/${client.check_nav_pending()}`;
        return;
      }
      if (client.check_on_event("TICK")) return client.timer_set({ event: "POLL", delay_ms: 5000, no_busy: true });
      if (client.check_on_event("STOP")) return client.timer_stop();
      if (client.check_on_navigated()) {
        client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Text text="${client._bind("state")}"/>` +
          `<Text text="${client._bind("pending")}"/></mvc:View>`);
      }
    }
  });
  const ok = (r) => { assert.equal(r.status, 200, r.text.slice(0, 300)); return r; };
  const start = ok(await P({ app: "ZCL_JS_NAV51", search: "&lgn=0001" }));
  assert.equal(start.json.MODEL.STATE, "start lgn=0001 none=", "the page's query, by name in any case; an unknown one is initial");
  assert.equal(start.json.MODEL.PENDING, "");

  const timer = ok(await P({ app: "ZCL_JS_NAV51", id: start.json.S_FRONT.ID, event: "TICK" }));
  assert.match(JSON.stringify(timer.json.S_FRONT), /"POLL"/, "the timer's event is declared to the browser");
  assert.match(JSON.stringify(timer.json.S_FRONT), /5000/);
  const stop = ok(await P({ app: "ZCL_JS_NAV51", id: timer.json.S_FRONT.ID, event: "STOP" }));
  assert.doesNotMatch(JSON.stringify(stop.json.S_FRONT), /"POLL"/, "timer_stop( ) armed it again");

  const called = ok(await P({ app: "ZCL_JS_NAV51", id: stop.json.S_FRONT.ID, event: "CALL" }));
  assert.equal(called.json.S_FRONT.APP, "ZCL_JS_NAV51_SUB");
  const back = ok(await P({ app: "ZCL_JS_NAV51_SUB", id: called.json.S_FRONT.ID, event: "LEAVE" }));
  assert.equal(back.json.S_FRONT.APP, "ZCL_JS_NAV51");
  assert.equal(back.json.MODEL.STATE, "back tag=detail", "check_on_nav_back( ) on the roundtrip the screen comes back, with the tag of the call");
  assert.equal(back.json.MODEL.PENDING, "false/true", "check_nav_pending( ) turned true with the call, inside the same main( )");
});

test("get_start_param( ) asks the framework for the first 64 names - a query of thousands does not hold the process", async () => {
  defineApp("ZCL_JS_MANY_PARAMS", class {
    state = "";
    main(client) {
      if (client.check_on_init()) this.state = `${client.get_start_param("p0")}/${client.get_start_param("p62")}/${client.get_start_param("p63")}`;
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Text text="${client._bind("state")}"/></mvc:View>`);
    }
  });
  const search = Array.from({ length: 3000 }, (_, i) => `&p${i}=v${i}`).join("");
  const began = Date.now();
  const r = await P({ app: "ZCL_JS_MANY_PARAMS", search });
  assert.equal(r.status, 200, r.text.slice(0, 300));
  assert.equal(r.json.MODEL.STATE, "v0/v62/", "the first 64 names - app_start and p0 to p62 - are answered; the rest are initial");
  // 3000 names took the turn for over a minute when every one was asked
  assert.ok(Date.now() - began < 5000, `${Date.now() - began} ms`);
});
