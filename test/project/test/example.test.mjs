// examples/bookshop is what a reader copies from, and nothing else in the
// suite serves it - so it is started here, as a child of its own, and each of
// its apps is driven once. The apps the other tests drive are this project's
// fixtures; a change that breaks only the example fails here.
import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { TEST_PROJECT, boot, post, viewXml, action } from "./server.mjs";

const root = path.resolve(TEST_PROJECT, "..", "..", "examples", "bookshop");

test("examples/bookshop starts and every app in it answers", async () => {
  const s = await boot("examples/bookshop", { root });
  try {
    const P = (o) => post(s.url, { user: "alice", ...o });
    for (const [app, title] of [["ZCL_JS_HELLO", "JS app"], ["ZCL_JS_BOOKS", "Books"],
      ["ZCL_JS_BUILDER", "view builder"], ["ZCL_JS_PICK", "pick"]]) {
      const r = await P({ app });
      assert.equal(r.status, 200, `${app}: ${r.text.slice(0, 300)}`);
      assert.match(viewXml(r) ?? "", new RegExp(`cap2UI5 - ${title}`), app);
    }

    // the Books app reads the project's own entity
    const start = await P({ app: "ZCL_JS_BOOKS" });
    const hit = await P({ app: "ZCL_JS_BOOKS", id: start.json.S_FRONT.ID, event: "SEARCH", model: { SEARCH: "Raven" } });
    assert.equal(hit.json.MODEL.HITS, 1, hit.text.slice(0, 300));

    // and the hello app greets
    const hello = await P({ app: "ZCL_JS_HELLO" });
    const go = await P({ app: "ZCL_JS_HELLO", id: hello.json.S_FRONT.ID, event: "GO", model: { NAME: "Ada" } });
    assert.match(JSON.stringify(action(go)), /Hello Ada/);
  } finally {
    s.kill();
  }
});

test("the bookshop loads pages on demand, writes via the catalog and sends only changed inputs", async () => {
  const s = await boot("bookshop paging", { root });
  try {
    let id = "";
    async function send(event = "", model = {}) {
      const r = await post(s.url, { user: "alice", app: "ZCL_JS_BOOKS", event, model, id });
      assert.equal(r.status, 200, r.text + s.out().slice(-1200));
      id = r.json.S_FRONT.ID;
      return r.json.MODEL;
    }
    assert.deepEqual((await send()).BOOKS, []);
    const first = await send("SEARCH");
    assert.equal(first.HITS, 5);
    assert.equal(first.BOOKS.length, 3);
    assert.equal(first.MORE, true);
    assert.deepEqual(Object.keys(first.BOOKS[0]).sort(), ["AUTHOR", "PRICE", "TITLE"]);
    assert.equal(first.OFFSET, undefined);
    assert.equal(first.CATALOG, undefined);
    const second = await send("NEXT");
    assert.equal(second.BOOKS.length, 2);
    assert.equal(second.MORE, false);
    assert.equal(new Set([...first.BOOKS,...second.BOOKS].map(b => b.TITLE)).size, 5);
    assert.deepEqual((await send("PREVIOUS")).BOOKS, first.BOOKS);
    assert.equal(await send("NOOP"), undefined);
    const added = await send("ADD", { SEARCH: "A new book" });
    assert.equal(added.BOOKS[0].TITLE, "A new book");
    const api = s.url.replace("/rest/root/z2ui5", "/odata/v4/catalog/");
    const headers = { Authorization: "Basic " + Buffer.from("alice:").toString("base64"), "Content-Type": "application/json" };
    const res = await fetch(api + "Books", { headers });
    assert.equal(res.status, 200);
    const books = (await res.json()).value;
    assert.equal(books.length, 6);
    assert.equal(books.filter(b => b.title === "A new book").length, 1);
    const bad = await fetch(api + "addBook", { method: "POST", headers, body: JSON.stringify({ title: " " }) });
    assert.equal(bad.status, 400);
  } finally { s.kill(); }
});
