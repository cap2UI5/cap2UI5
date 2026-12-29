// One version, and a release that follows the runtime.
//
// The four packages of this repository - plugin/, abap2js/, agent/, samples/ -
// are released together, under one version and one tag `v<version>`, and a
// release follows a release of @abap2ui5/node-runtime: what cap2UI5 adds to a
// CAP project is that runtime, hosted, so "which abap2UI5 is this" has one
// answer per cap2UI5 version. This script is the only place that writes those
// numbers, and the gate that keeps them in step.
//
//   node scripts/release.mjs check [--tag v0.12.0]
//       every package at one version, each peer and example range on it, the
//       runtime pinned exactly. With --tag: that version is the tag's.
//   node scripts/release.mjs prepare <version> [--runtime <version>] [--date YYYY-MM-DD] [--write]
//       sets the version everywhere, the runtime pin when given, and moves
//       each changelog's Unreleased lines under the version. Without --write
//       it says what it would change.
//   node scripts/release.mjs follow-runtime [--write]
//       asks the registry for the newest @abap2ui5/node-runtime; when it is
//       newer than the pin, prepares a release on it: the version the
//       manifests carry when it was never prepared, the next minor otherwise
//       (a runtime release may change what an app sees). Prints `runtime=<version>` and `version=<version>` when
//       there is something to release, nothing otherwise.
//       .github/workflows/follow-runtime.yml opens the pull request.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const PACKAGES = ["plugin", "abap2js", "agent", "samples"]; // the plugin first: the others name it
const RUNTIME = "@abap2ui5/node-runtime";
const PLUGIN = "@cap2ui5/cds-plugin";
const OURS = /^@cap2ui5\//;

const read = (file) => JSON.parse(readFileSync(path.join(ROOT, file), "utf8"));
const manifest = (dir) => read(dir + "/package.json");
const semver = /^\d+\.\d+\.\d+$/;
const newer = (a, b) => a.localeCompare(b, "en", { numeric: true }) > 0;

// every place a version of ours is written, as [file, path into the JSON, wanted value]
function wanted(version, runtime) {
  const rows = [];
  for (const dir of PACKAGES) {
    const pkg = manifest(dir);
    rows.push([dir, ["version"], version]);
    if (pkg.peerDependencies?.[PLUGIN]) rows.push([dir, ["peerDependencies", PLUGIN], "^" + version]);
    // a package's own dev copies of its siblings: the workspace links them, and
    // the exact number keeps npm from fetching a published one beside the link
    for (const name of Object.keys(pkg.devDependencies || {})) {
      if (OURS.test(name)) rows.push([dir, ["devDependencies", name], version]);
    }
  }
  for (const dir of ["examples/stack"]) {
    for (const name of Object.keys(manifest(dir).dependencies || {})) {
      if (OURS.test(name)) rows.push([dir, ["dependencies", name], "^" + version]);
    }
  }
  if (runtime) rows.push(["plugin", ["dependencies", RUNTIME], runtime]);
  return rows;
}

// The manifests carry the version of the NEXT release while it is being worked
// on; a release is prepared once the changelog has a section for it.
const prepared = (version) => readFileSync(path.join(ROOT, "plugin/CHANGELOG.md"), "utf8").includes(`## [${version}]`);

const get = (obj, keys) => keys.reduce((o, k) => o?.[k], obj);

function check(tag) {
  const version = manifest("plugin").version;
  const problems = [];
  for (const [dir, keys, value] of wanted(version)) {
    const found = get(manifest(dir), keys);
    if (found !== value) problems.push(`${dir}/package.json ${keys.join(".")} is ${found}, expected ${value}`);
  }
  const pin = manifest("plugin").dependencies[RUNTIME];
  if (!semver.test(pin)) problems.push(`plugin/package.json pins ${RUNTIME} as "${pin}" - an exact version, so a cap2UI5 version names one runtime`);
  if (tag && tag !== "v" + version) problems.push(`the tag is ${tag}, the packages say ${version}`);
  for (const dir of PACKAGES) {
    const log = readFileSync(path.join(ROOT, dir, "CHANGELOG.md"), "utf8");
    if (!log.includes("## [Unreleased]")) problems.push(`${dir}/CHANGELOG.md has no Unreleased section`);
    if (tag && !log.includes(`## [${version}]`)) problems.push(`${dir}/CHANGELOG.md has no section for ${version}`);
  }
  if (problems.length) {
    for (const p of problems) console.error("release: " + p);
    process.exit(1);
  }
  console.log(`release: ${PACKAGES.length} packages at ${version}, on ${RUNTIME} ${pin}`);
}

function prepare(version, { runtime, date = new Date().toISOString().slice(0, 10), write }) {
  if (!semver.test(version || "")) throw Error("usage: release.mjs prepare <version> [--runtime <version>] [--date YYYY-MM-DD] [--write]");
  if (runtime && !semver.test(runtime)) throw Error(`--runtime ${runtime} is not a version`);
  if (new Date(date).toISOString().slice(0, 10) !== date) throw Error(`--date ${date} is not a date`);
  const current = manifest("plugin").version;
  if (!newer(version, current) && !(version === current && !prepared(current))) throw Error(`${version} is not newer than ${current}`);

  const files = new Map(); // validated as a whole, then written
  const json = (dir) => files.get(dir + "/package.json") ?? files.set(dir + "/package.json", manifest(dir)).get(dir + "/package.json");
  for (const [dir, keys, value] of wanted(version, runtime)) {
    const target = keys.slice(0, -1).reduce((o, k) => o[k], json(dir));
    target[keys.at(-1)] = value;
  }
  const pin = runtime || manifest("plugin").dependencies[RUNTIME];
  for (const dir of PACKAGES) {
    const file = dir + "/CHANGELOG.md";
    const text = readFileSync(path.join(ROOT, file), "utf8");
    if (!text.includes("## [Unreleased]")) throw Error(`${file} has no Unreleased section`);
    if (text.includes(`## [${version}]`)) throw Error(`${file} already has ${version}`);
    // the plugin's entry names the runtime: the one line a reader of any
    // release looks for
    const runs = dir === "plugin" ? `\n\nRuns on \`${RUNTIME}\` ${pin}.` : "";
    files.set(file, text.replace("## [Unreleased]", `## [Unreleased]\n\n## [${version}] - ${date}${runs}`));
  }
  for (const [file, content] of files) {
    console.error((write ? "wrote " : "would write ") + file);
    if (write) writeFileSync(path.join(ROOT, file), typeof content === "string" ? content : JSON.stringify(content, null, 2) + "\n");
  }
}

function followRuntime({ write }) {
  const pin = manifest("plugin").dependencies[RUNTIME];
  const latest = execFileSync("npm", ["view", RUNTIME, "version"], { encoding: "utf8" }).trim();
  if (!semver.test(latest)) throw Error(`the registry answered "${latest}" for ${RUNTIME}`);
  if (!newer(latest, pin)) {
    console.error(`release: ${RUNTIME} ${pin} is the newest published - nothing to follow`);
    return;
  }
  // the version being worked on, when it was never prepared; the next minor
  // after a released one
  const current = manifest("plugin").version;
  const [major, minor] = current.split(".").map(Number);
  const version = prepared(current) ? `${major}.${minor + 1}.0` : current;
  prepare(version, { runtime: latest, write });
  console.log(`runtime=${latest}`);
  console.log(`version=${version}`);
}

const [, , command, ...rest] = process.argv;
const flag = (name) => (rest.includes(name) ? rest[rest.indexOf(name) + 1] : undefined);
try {
  if (command === "check") check(flag("--tag"));
  else if (command === "prepare") prepare(rest[0], { runtime: flag("--runtime"), date: flag("--date"), write: rest.includes("--write") });
  else if (command === "follow-runtime") followRuntime({ write: rest.includes("--write") });
  else throw Error("usage: release.mjs check | prepare <version> | follow-runtime");
} catch (e) {
  console.error("release: " + e.message);
  process.exit(1);
}
