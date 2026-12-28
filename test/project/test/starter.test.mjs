import { URL } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { post, serve, viewXml } from "./server.mjs";

// The starter the cap2ui5 skill hands an agent (skills/cap2ui5/assets): it has
// to register, render and take an event against a real server, or the skill
// teaches an app that does not run.
const server = serve();
const assets = new URL("../../../skills/cap2ui5/assets/", import.meta.url);

test("the skill's starter registers, renders and handles a real draft event", async () => {
  await import(new URL("counter.mjs", assets));
  const start = await post(server.url, { app: "COUNTER", user: "alice" });
  assert.equal(start.status, 200);
  assert.ok(viewXml(start).includes("ADD"));
  const r = await post(server.url, { app: "COUNTER", user: "alice", id: start.json.S_FRONT.ID, event: "ADD", model: {} });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.MODEL, { COUNT: 1 });
});
