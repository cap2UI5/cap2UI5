// Multitenancy: the drafts of a tenant are in the tenant's database.
//
// The fixture project in fixtures/mtx/ is multitenant with @sap/cds-mtxs and
// a SQLite database per tenant (mtx-t1.sqlite, mtx-t2.sqlite beside the
// configured url) - what `cds watch` runs for a multitenant project on a
// laptop. The draft store reads and writes through cds.run, which follows
// cds.context, so a roundtrip of a t1 user reads and writes t1's database and
// nothing else; the session the roundtrip runs in is the tenant's and the
// user's (cds-plugin.js, `owner`). CAP's mocked users carry their tenant:
// alice and bob are t1's, erin is t2's.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { TEST_PROJECT, actions, boot, post } from "./server.mjs";

const PROJECT = path.join(TEST_PROJECT, "test", "fixtures", "mtx");
const APP = "ZCL_FIXTURE_NOTE";
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cap2ui5-mtx-"));

let s;
const base = () => `http://127.0.0.1:${s.port}`;
const basic = (user) => "Basic " + Buffer.from(`${user}:`).toString("base64");

before(async () => {
  s = await boot("mtx", { root: PROJECT, env: { CDS_REQUIRES_DB_CREDENTIALS_URL: path.join(dir, "mtx.sqlite") } });
  for (const tenant of ["t1", "t2"]) {
    // the subscription, as the SaaS registry's callback does it: deploys
    // the model - cap2ui5.Drafts included - into a database of the tenant's own
    const r = await fetch(`${base()}/-/cds/deployment/subscribe`, {
      method: "POST",
      headers: { Authorization: basic("yves"), "Content-Type": "application/json" },
      body: JSON.stringify({ tenant }),
    });
    assert.equal(r.status, 204, `subscribing ${tenant}: ${await r.text()}`);
  }
});
after(() => {
  s?.kill();
  fs.rmSync(dir, { recursive: true, force: true });
});

/** the drafts in a tenant's database */
function drafts(tenant) {
  const db = new DatabaseSync(path.join(dir, `mtx-${tenant}.sqlite`), { readOnly: true });
  try { return db.prepare("SELECT id FROM cap2ui5_Drafts").all().map((r) => r.id); }
  finally { db.close(); }
}

/** start the app as `user`, type `note`, and have it shown back */
async function note(user, text) {
  const start = await post(s.url, { app: APP, user });
  assert.equal(start.status, 200, start.text.slice(0, 500));
  const id = start.json.S_FRONT.ID;
  const shown = await post(s.url, { app: APP, user, id, event: "SHOW", model: { NOTE: text } });
  assert.equal(shown.status, 200, shown.text.slice(0, 500));
  assert.deepEqual(actions(shown)[0]?.[2], `note: ${text}`);
  return { id, next: shown.json.S_FRONT.ID };
}

test("each tenant's roundtrips keep their drafts in the tenant's own database", async () => {
  const alice = await note("alice", "from t1");
  const erin = await note("erin", "from t2");

  const [t1, t2] = [drafts("t1"), drafts("t2")];
  assert.ok(t1.includes(alice.id) && t1.includes(alice.next), `t1's database: ${t1}`);
  assert.ok(t2.includes(erin.id) && t2.includes(erin.next), `t2's database: ${t2}`);
  assert.ok(!t1.includes(erin.id) && !t1.includes(erin.next), "a t2 draft in t1's database");
  assert.ok(!t2.includes(alice.id) && !t2.includes(alice.next), "a t1 draft in t2's database");
  // the provider's database (t0) has no cap2ui5.Drafts at all, and no
  // database without a tenant was opened for one
  assert.ok(!fs.existsSync(path.join(dir, "mtx.sqlite")), "a draft went to a database of no tenant");
});

test("another tenant's draft id finds nothing - the draft is not in its database", async () => {
  const alice = await note("alice", "only t1's");
  const r = await post(s.url, { app: APP, user: "erin", id: alice.next, event: "SHOW", model: {} });
  assert.equal(r.status, 410, r.text.slice(0, 500));      // the framework's "session expired"
  assert.match(r.text, /^NO_DRAFT_ENTRY_OF_PREVIOUS_REQUEST_FOUND/);
  assert.doesNotMatch(r.text, /only t1's/);
  // and the draft is still alice's to continue
  const again = await post(s.url, { app: APP, user: "alice", id: alice.next, event: "SHOW", model: {} });
  assert.equal(again.status, 200, again.text.slice(0, 500));
  assert.equal(actions(again)[0]?.[2], "note: only t1's");
});

test("concurrent drafts stay isolated while the other tenant is reading", async () => {
  const owners=["alice","erin","bob","erin"];
  const notes=await Promise.all(owners.map((user,i)=>note(user,"parallel "+i)));
  await Promise.all(notes.map(async ({next},i)=>{
    const user=owners[i]==="erin"?"alice":"erin";
    const response=await post(s.url,{app:APP,user,id:next,event:"SHOW",model:{}});
    assert.equal(response.status,410);
    assert.doesNotMatch(response.text,/parallel/);
    const own=await post(s.url,{app:APP,user:owners[i],id:next,event:"SHOW",model:{}});
    assert.equal(actions(own)[0]?.[2],"note: parallel "+i);
  }));
});
