// Published metadata is authoritative for the installable channel.
// Only read manifests. No scripts from npm or the docs repository run here.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const npm = (...args) => JSON.parse(execFileSync("npm",["view",...args,"--json"],{encoding:"utf8"}));
const plugin = npm("@cap2ui5/cds-plugin");
const samples = npm("@cap2ui5/samples");
const peer = samples.peerDependencies[plugin.name];
const matches = [].concat(npm(plugin.name+"@"+peer,"version"));
assert(matches.includes(plugin.version),"samples peer excludes the latest plugin");
const runtime = plugin.dependencies["@abap2ui5/node-runtime"];
assert.equal(npm("@abap2ui5/node-runtime@"+runtime,"version"),runtime);
const doc = readFileSync(process.argv[2] || "../docs/docs/guide/versions.md","utf8");
for(const text of ["plugin "+plugin.version,"samples "+samples.version])
  assert(doc.includes(text),"Update stable documentation for "+text);
if (!plugin.bin?.cap2ui5) {
  for (const name of ["agent","abap2js"]) {
    const pkg = npm("@cap2ui5/"+name);
    assert([].concat(npm(plugin.name+"@"+pkg.peerDependencies[plugin.name],"version")).includes(plugin.version),
      name+" peer excludes latest plugin");
  }
}
console.log({ plugin:plugin.version, samples:samples.version, runtime, peer });
