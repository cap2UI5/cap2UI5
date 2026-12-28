import {test} from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
test("landing page ships its walkthrough and links to the lab",()=>{
  const html=readFileSync("index.html","utf8");
  for(const file of ["portal.js","portal.css","orders.png","orders.mp4","orders.js","home.css","preview.html","counter.js","hello.js"]) {
    assert.ok(html.includes(file) && existsSync(file),file);
  }
  assert.ok(html.includes("/samples/lab.html#id=hello"));
  assert.ok(html.includes("npm add @cap2ui5/cds-plugin"));
  assert.ok(html.includes("/samples/migrate.html"));
});
test("handover precedes the human decision and resets",async()=>{
  const nodes={};
  globalThis.document={getElementById:id=>nodes[id]??={replaceChildren(...rows){this.rows=rows;}},createElement:()=>({append(){}})};
  await import("../orders.js");
  for(const title of ["Find open orders","Three matches","Review order","Pending approval","Decision recorded","Find open orders"]){
    assert.equal(nodes.summary.textContent,title);
    nodes.advance.onclick();
  }
  nodes.reset.onclick();
  assert.equal(nodes.orders.rows.length,4);
});

test("status is linked, uses the portal and can render before the gallery deploys",()=>{
  const home=readFileSync("index.html","utf8");
  const status=readFileSync("status.html","utf8");
  const nav=/<nav class="portal".*?<\/nav>/s;
  assert.ok(home.includes("/status.html"));
  assert.equal(status.match(nav)[0],home.match(nav)[0]);
  for(const path of ["/samples/coverage.json","/samples/migrate.html","/docs/guide/versions","docs/parallel.md"])
    assert.ok(status.includes(path));
});

test("the homepage connects the interactive starter, delivery guide and generated API",()=>{
  const home=readFileSync("index.html","utf8");
  for(const target of ["/samples/lab.html#id=494","/docs/guide/delivery","/docs/api/generated"])
    assert.ok(home.includes(target));
});
