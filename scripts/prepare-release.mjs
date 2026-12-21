// Run from the repository root. Validate the entire change before writing.
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const [, , version, date = new Date().toISOString().slice(0,10)] = process.argv;
assert.match(version || "", /^\d+\.\d+\.\d+$/);
assert.equal(new Date(date).toISOString().slice(0,10), date);
const changes = new Map();
for (const dir of ["plugin","agent","abap2js"]) {
  const file = dir+"/package.json";
  const pkg = JSON.parse(readFileSync(file,"utf8"));
  assert(version.localeCompare(pkg.version,"en",{numeric:true}) > 0, "Expected a newer version");
  pkg.version = version;
  if (dir !== "plugin") pkg.peerDependencies["@cap2ui5/cds-plugin"] = "^"+version;
  changes.set(file, JSON.stringify(pkg,null,2)+"\n");
  const log = dir+"/CHANGELOG.md";
  const text = readFileSync(log,"utf8");
  assert(text.includes("## [Unreleased]") && !text.includes("## ["+version+"]"));
  changes.set(log,text.replace("## [Unreleased]", "## [Unreleased]\n\n## ["+version+"] - "+date));
}
for (const [file,text] of changes) {
  console.log(file);
  if (process.argv.includes("--write")) writeFileSync(file,text);
}
