import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { create, diagnose } from "../../../abap2js/lib/project.js";
test("doctor checks the project and reports actionable configuration errors",()=>{
  const pkg={dependencies:{"@cap2ui5/cds-plugin":"*"}};
  const report=diagnose(pkg);
  assert.ok(report.installed["@abap2ui5/node-runtime"]);
  assert.deepEqual(report.errors,[]);
  pkg.cds={requires:{cap2ui5:{queue_timeout:-1}}};
  assert.match(diagnose(pkg).errors.join(),/queue_timeout/);
});
test("agent starter enables MCP and supplies an app",()=>{
  const cwd=process.cwd(),dir=mkdtempSync(join(tmpdir(),"starter-"));
  try {
    process.chdir(dir);
    create(["orders","--agent-app","--ts"]);
    const pkg=JSON.parse(readFileSync("orders/package.json"));
    assert.ok(pkg.dependencies["@cap2ui5/agent"]);
    assert.equal(pkg.cds.requires.cap2ui5.agent,true);
    assert.match(readFileSync("orders/src/hello.ts","utf8"),/Next book/);
  } finally {process.chdir(cwd);rmSync(dir,{recursive:true,force:true});}
});
