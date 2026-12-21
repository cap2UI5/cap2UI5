import { test } from "node:test";
import assert from "node:assert/strict";
import { defineScreen } from "@cap2ui5/cds-plugin";
import { post, serve } from "./server.mjs";

const s = serve();
test("only state persists, locals are fresh and handler lookup is explicit", async () => {
  const app = "ZCL_SCREEN_TEST";
  defineScreen(app, {
    state: () => ({ clicks: 0 }),
    locals: () => ({ calls: 0 }),
    view: ({ client }) => `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Text text="${client._bind("clicks")}"/></mvc:View>`,
    events: { async INC({ state, locals }) { await Promise.resolve(); state.clicks += ++locals.calls; } },
  });
  let id = "";
  for (const [event, n] of [["", 0], ["INC", 1], ["constructor", undefined], ["INC", 2]]) {
    const r = await post(s.url, { user: "alice", app, event, id });
    assert.equal(r.status, 200, r.text.slice(0, 250));
    assert.deepEqual(r.json.MODEL, n === undefined ? undefined : { CLICKS: n });
    id = r.json.S_FRONT.ID;
  }
  assert.throws(() => defineScreen("BAD", { state: () => ({}), view() {}, events: { BAD: 1 } }), /Invalid screen handler/);
  assert.throws(() => defineScreen("BAD", { state: () => ({ main: 1 }), view() {} }), /plain record/);
});
