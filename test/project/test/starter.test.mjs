import { URL } from "node:url";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInThisContext } from "node:vm";
import ts from "typescript";
import { post, serve, viewXml } from "./server.mjs";

const server = serve();
const assets = new URL("../../../skills/cap2ui5/assets/", import.meta.url);

test("the agent starters register, render and handle a real draft event", async () => {
  await import(new URL("counter.mjs", assets));
  const source = readFileSync(new URL("search.ts", assets), "utf8");
  const { outputText } = ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}});
  runInThisContext("(function(require, exports) {" + outputText + "\n})")(createRequire(import.meta.url), {});
  for (const [app,event,model,expected] of [
    ["COUNTER","ADD",{},{COUNT:1}],
    ["TITLE_SEARCH","SEARCH",{QUERY:"Raven"},{QUERY:"Raven",ROWS:[{TITLE:"The Raven"}]}],
  ]) {
    const start = await post(server.url,{app,user:"alice"});
    assert.equal(start.status,200);
    assert.ok(viewXml(start).includes(event));
    const r = await post(server.url,{app,user:"alice",id:start.json.S_FRONT.ID,event,model});
    assert.equal(r.status,200);
    assert.deepEqual(r.json.MODEL,expected);
  }
});
