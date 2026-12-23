// Closed-loop HTTP load, one independent draft per virtual user. The next
// event moves to the next instance, proving the draft is actually shared.
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { boot, post, action, SQLITE } from "./test/server.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { version, abap2ui5 } = require("@abap2ui5/node-runtime/package.json");
const [workers = 1, rounds = 10, delay = 20] = process.argv.slice(2).map(Number);
if (![workers, rounds, delay].every(Number.isSafeInteger) || workers < 1 || workers > 16 || rounds < 1 || delay < 0)
  throw new Error("usage: node load.mjs [instances 1..16] [rounds >=1] [wait ms >=0]");
if (workers > 1 && SQLITE) throw new Error("multiple instances require a shared database (PostgreSQL)");
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
const servers = [];
try {
  for (let i = 0; i < workers; i++) servers.push(await boot("load " + i));
  const overlap = servers.every(s => s.out().includes("give the framework"));
  console.log(JSON.stringify({version, commit: abap2ui5?.commit, overlap, workers, rounds, delay, db: SQLITE ? "sqlite" : "postgres"}));
  for (const users of [1, 10, 50, 100]) {
    const times = [];
    let bytes = 0;
    async function send(i, step, id) {
      const ms = delay + i % 10;
      const start = performance.now();
      const r = await post(servers[(i + step) % workers].url, {
        user: "load" + i, app: "ZCL_JS_SLOW", id, event: id ? "WAIT" : "", model: id ? { MS: ms } : {},
      });
      const elapsed = performance.now() - start;
      if (r.status !== 200) console.error(servers[(i + step) % workers].out().slice(-4000));
      assert.equal(r.status, 200, r.text.slice(0, 250));
      assert.ok(r.json?.S_FRONT?.ID);
      if (id) assert.equal(action(r)?.[2], "waited " + ms);
      if (step > 1) { times.push(elapsed); bytes += Buffer.byteLength(r.text); }
      return r.json.S_FRONT.ID;
    }
    const ids = await Promise.all(Array.from({length: users}, async (_, i) => send(i, 1, await send(i, 0))));
    const start = performance.now();
    await Promise.all(ids.map(async (id, i) => {
      for (let n = 0; n < rounds; n++) id = await send(i, n + 2, id);
    }));
    const rps = times.length * 1000 / (performance.now() - start);
    times.sort((a, b) => a - b);
    const pct = p => Math.round(times[Math.ceil(times.length * p / 100) - 1]);
    // RSS at round completion, summed across the server processes only.
    const rssKiB = process.platform === "win32" ? null : servers.reduce((total,s) =>
      total + Number(execFileSync("ps",["-o","rss=","-p",String(s.pid)],{encoding:"utf8"})),0);
    const row = {version, overlap, workers, rounds, delay, rssKiB, users, requests: times.length, rps: +rps.toFixed(1), p50: pct(50),
      p95: pct(95), p99: pct(99), meanResponseBytes: Math.round(bytes / times.length)};
    console.log(JSON.stringify(row));
    if(process.env.LOAD_REPORT) appendFileSync(process.env.LOAD_REPORT,JSON.stringify(row)+"\n");
  }
} finally {
  for (const s of servers) s.kill();
}
