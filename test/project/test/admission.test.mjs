import { test } from "node:test";
import assert from "node:assert/strict";
import admission from "../../../plugin/lib/capacity.js";
test("expired waiters never open a transaction or steal the next slot", async () => {
  const run = admission.capacity(2, 20);
  let release;
  const first = run(() => new Promise(resolve => { release = resolve; }));
  const calls = [];
  await assert.rejects(run(() => calls.push("expired")), admission.QueueTimeout);
  const next = run(() => calls.push("next"));
  release();
  await Promise.all([first, next]);
  assert.deepEqual(calls, ["next"]);
  assert.equal(await run(() => 42), 42);
});
