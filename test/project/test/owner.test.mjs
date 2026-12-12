// A draft belongs to the user id CAP names, exactly: an id that differs by a
// blank is somebody else, and gets the answer a missing draft gets.
import assert from "node:assert/strict";
import { test } from "node:test";
import { post, serve } from "./server.mjs";

process.env.CDS_REQUIRES_AUTH = JSON.stringify({ kind: "mocked", users: {
  alice: { roles: ["authenticated-user"] },
  padded: { id: "alice ", roles: ["authenticated-user"] },
} });
const s = serve();

test("an id with a trailing blank is not the id without - it continued alice's draft, trimmed", async () => {
  const start = await post(s.url, { app: "ZCL_JS_HELLO", user: "alice" });
  assert.equal(start.status, 200, start.text.slice(0, 300));
  const other = await post(s.url, { id: start.json.S_FRONT.ID, user: "padded" });
  assert.equal(other.status, 410, other.text.slice(0, 300));
  const own = await post(s.url, { id: start.json.S_FRONT.ID, user: "alice" });
  assert.equal(own.status, 200, "and alice still has hers");
});
