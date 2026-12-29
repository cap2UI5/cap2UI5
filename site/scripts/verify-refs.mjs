#!/usr/bin/env node
/**
 * verify-refs — check that what the docs claim about the code is still true.
 *
 * WHY THIS EXISTS
 * ---------------
 * Every documentation defect found in the 2026-08 audit was the same kind:
 * the docs named a file path, a class or a sample that had moved or never
 * existed. Layer paths still pointed at pre-rename locations, the most
 * prominent "try it now" link named a sample class that is not in the
 * catalogue, and a security section described an auth setup the code had
 * long since replaced.
 *
 * None of that is caught by `vitepress build`: it validates that internal
 * MARKDOWN links resolve, and nothing at all about the world outside the
 * docs. This is the docs' equivalent — it reads the same ground truth
 * AGENTS.md declares and fails when prose and repository disagree.
 *
 * WHERE THE GROUND TRUTH IS (one repository, 2026-12)
 * ---------------------------------------------------
 * This site is `site/` of cap2UI5/cap2UI5, and everything it describes is in
 * the same checkout: `plugin/`, `abap2js/`, `agent/`, `samples/`,
 * `examples/`, `home/`. So the checkout this script is in answers for
 * repository paths, for the app ids `?app_start=` may name, for what
 * `require("@cap2ui5/cds-plugin")` exports, for the plugin's options and for
 * which runtime release is pinned. It used to be a second checkout beside the
 * docs repository, at whatever commit somebody had there; now a page and the
 * code it describes cannot be at different commits.
 *
 * One thing is still not in the committed tree: the FRAMEWORK CLASSES the
 * docs name (z2ui5_cl_..., z2ui5_if_...). They are abap2UI5's ABAP,
 * transpiled into @abap2ui5/node-runtime - and `runtime/` here is that
 * package's stand-in, filled by `scripts/assemble-runtime.sh` and gitignored.
 * The class inventory is read from `runtime/downport/`, the ABAP the hosted
 * runtime was transpiled from: the classes of the runtime the suite runs on,
 * where a checkout of abap2UI5's main could be ahead of it or behind.
 * A fresh clone has no `runtime/downport/`; then the class check is skipped
 * and the run says so - and `--require-checkout`, which CI passes after it
 * assembled the runtime, makes that a failure instead of a pass that checked
 * nothing.
 *
 * WHAT IT CHECKS
 * --------------
 *   1. repository paths in backticks (`plugin/…`, `examples/…`, …) exist in
 *      a cap2UI5 checkout. Reader-owned paths (`srv/apps/…`, `db/…`) are NOT
 *      claims about this repository and are deliberately not matched.
 *   2. every `?app_start=<id>` names an app that is registered somewhere —
 *      with `defineApp("ID", …)` in the checkout (the examples, the samples
 *      package), or in the same documentation page (a page that teaches an
 *      app may name it).
 *   3. every z2ui5 class named in backticks exists in the ABAP the hosted
 *      runtime is built from - or is an app this repository registers under
 *      that name (the samples are `Z2UI5_CL_SMP_APP_…`, as in abap2UI5).
 *   4. every `require("@cap2ui5/cds-plugin")` or `import { … } from
 *      "@cap2ui5/cds-plugin"` in a FENCED CODE BLOCK names only what the
 *      package actually exports (`import { type X }` and `import type { X }`
 *      are checked against what plugin/index.d.ts declares), and a
 *      "@cap2ui5/cds-plugin/<sub>" specifier lands on a file that exists. Two dead packages are reported by name,
 *      in either form: "abap2UI5/…", the port's package, and "cap2ui5", the
 *      plugin's name up to 0.2.0, now a deprecated placeholder on npm.
 *   5. every plugin option named as `cds.requires.cap2ui5.<key>` is a key the plugin
 *      really defines, every three-part release number (1.x.y) is the runtime
 *      release the checkout pins or an allowlisted historical number, and a
 *      `"@cap2ui5/cds-plugin": "^x.y.z"` a page tells a reader to write is a
 *      range the plugin's own version actually falls in (and a dependency on
 *      the deprecated `"cap2ui5"` is reported whatever its range).
 *   6. no page links the published site by a host name, and none links one of
 *      the repositories that moved into this one. The landing page and the
 *      gallery are parts of the same site as the documentation, under a base
 *      path only the build knows (SITE_BASE), so a link to them is written
 *      `site:samples/` and resolved by docs/.vitepress/config.mjs; and
 *      cap2UI5/samples, samples-stack, docs and cap2UI5.github.io are
 *      `samples/`, `examples/stack/`, `site/` and `home/` here.
 *
 * Check 4 exists because the first three did not see the largest defect this
 * site ever had. Fenced blocks were skipped wholesale as "examples, not
 * claims" — but an example is the one claim every reader copies, and thirteen
 * pages went on teaching `z2ui5_cl_xml_view` for months after the class was
 * gone. A retired API is not visible in prose; it is visible in the import
 * line above the example, and that line is a claim about the package.
 *
 * Usage (from site/):
 *   node scripts/verify-refs.mjs            # this checkout, and its runtime/downport
 *   node scripts/verify-refs.mjs --list     # print the resolved inventory
 *   node scripts/verify-refs.mjs --require-checkout   # runtime not assembled = error
 *   CAP2UI5_DIR=…  another cap2UI5 checkout to compare against (a release tag, say)
 *   ABAP2UI5_DIR=… a checkout of abap2UI5/abap2UI5: its src/ instead of runtime/downport
 *
 * Exits 1 on a broken claim, with the file and line to fix. When the runtime
 * is not assembled it says so and skips the class check - a missing runtime
 * is a setup gap, not a documentation defect. That leniency is right on a
 * laptop and wrong in CI: a workflow that loses the assembly step would go on
 * passing while checking nothing. `--require-checkout` turns every skip into
 * a failure, and `npm run check:ci` passes it.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = path.join(ROOT, "docs");
// The repository this site is in. CAP2UI5_DIR compares against another
// checkout instead - a release tag, to see what the published version says.
const APP = path.resolve(process.env.CAP2UI5_DIR || path.join(ROOT, ".."));
// Where the framework's classes are: the ABAP of the runtime the suite runs
// on, which scripts/assemble-runtime.sh puts into runtime/downport. A
// checkout of abap2UI5 (its src/) can stand in for it.
const CLASSES = process.env.ABAP2UI5_DIR
  ? path.join(path.resolve(process.env.ABAP2UI5_DIR), "src")
  : path.join(APP, "runtime", "downport");
const LIST = process.argv.includes("--list");
const REQUIRE_CHECKOUT = process.argv.includes("--require-checkout");

const missing = [];
const haveApp = fs.existsSync(path.join(APP, "plugin", "package.json"));
// A directory is not enough: an interrupted assembly leaves one behind. The
// client's interface is the one name every page uses.
const haveUpstream = (function find(dir) {
  if (!fs.existsSync(dir)) return false;
  return fs.readdirSync(dir, { withFileTypes: true }).some((e) =>
    e.isDirectory() ? find(path.join(dir, e.name)) : e.name === "z2ui5_if_client.intf.abap");
})(CLASSES);
if (!haveApp) {
  missing.push(`  cap2UI5: no plugin/package.json in ${APP} — `
    + (process.env.CAP2UI5_DIR ? `CAP2UI5_DIR does not name a cap2UI5 checkout` : `this site is not inside a cap2UI5 checkout; set CAP2UI5_DIR`));
}
if (!haveUpstream) {
  missing.push(process.env.ABAP2UI5_DIR
    ? `  the framework's classes: no z2ui5_if_client under ${CLASSES} — ABAP2UI5_DIR does not name a checkout of abap2UI5/abap2UI5`
    : `  the framework's classes: ${CLASSES} is not assembled — run scripts/assemble-runtime.sh in the checkout `
      + `(--package <the release plugin/package.json pins>, or an upstream build), or set ABAP2UI5_DIR to a checkout of abap2UI5/abap2UI5`);
}

if (missing.length) {
  const how = missing.join("\n");
  if (REQUIRE_CHECKOUT) {
    console.error(`verify-refs: missing ground truth — required by --require-checkout.\n${how}`);
    console.error(`\nSkipping here would mean the run checked nothing while reporting success.`);
    process.exit(1);
  }
  console.log(`verify-refs: skipping the checks that need what is missing.\n${how}`);
  if (missing.length === 2) process.exit(0);
}

// ---- inventory of the repository ------------------------------------------
/** every file path in the checkout, repo-relative, excluding installs, build
 *  output and the runtime's transpiled trees, which are ASSEMBLED rather than
 *  committed — a path only an assembled checkout has is not one a reader finds
 *  on GitHub. */
function inventory(dir, base = dir, out = new Set()) {
  const SKIP = new Set(["node_modules", ".git", "gen", "dist", ".vitepress", "_site", ".upstream", ".protocol"]);
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    const rel = path.relative(base, p).split(path.sep).join("/");
    if (/^runtime\/(output|setup)$/.test(rel)) continue;   // assembled, gitignored
    out.add(rel);
    if (e.isDirectory()) inventory(p, base, out);
  }
  return out;
}

const files = haveApp ? inventory(APP) : new Set();

/** app ids: what defineApp( ) registers in the checkout, lowercased - and
 *  those of them a reader can open: the samples package and the examples,
 *  where an app may carry an ABAP class name (Z2UI5_CL_SMP_APP_493). */
const appIds = new Set();
const shippedApps = new Set();
if (haveApp) {
  for (const f of files) {
    if (!/\.(c|m)?js$/.test(f)) continue;
    const src = fs.readFileSync(path.join(APP, f), "utf8");
    for (const m of src.matchAll(/defineApp\(\s*["'`]([A-Za-z0-9_]+)["'`]/g)) {
      appIds.add(m[1].toLowerCase());
      if (/^(samples\/srv\/apps|examples)\//.test(f)) shippedApps.add(m[1].toLowerCase());
    }
  }
}

/** what `require("@cap2ui5/cds-plugin")` hands back — read from the package, not guessed */
const PLUGIN_EXPORTS = (() => {
  if (!haveApp) return null;
  const idx = path.join(APP, "plugin", "index.js");
  if (!fs.existsSync(idx)) return null;
  const src = fs.readFileSync(idx, "utf8");
  const m = /module\.exports\s*=\s*\{([^}]*)\}/.exec(src);
  if (m) return new Set(m[1].split(",").map((s) => s.split(":")[0].trim()).filter(Boolean));
  // `module.exports = require("./lib/x")` — read the names off that module
  const re = /module\.exports\s*=\s*require\(\s*["'`](\.[^"'`]+)["'`]\s*\)/.exec(src);
  if (!re) return null;
  const lib = path.join(APP, "plugin", re[1].replace(/^\.\//, "").replace(/\.js$/, "") + ".js");
  const inner = /module\.exports\s*=\s*\{([^}]*)\}/.exec(fs.readFileSync(lib, "utf8"));
  return inner ? new Set(inner[1].split(",").map((s) => s.trim()).filter(Boolean)) : null;
})();

/** what the package's declarations export - the names an `import { type X }`
 *  or an `import type { X }` may ask for. Types are no members of index.js. */
const PLUGIN_TYPES = (() => {
  if (!haveApp) return null;
  const dts = path.join(APP, "plugin", "index.d.ts");
  if (!fs.existsSync(dts)) return null;
  const src = fs.readFileSync(dts, "utf8");
  const names = new Set([...src.matchAll(/^export\s+(?:declare\s+)?(?:interface|type|class|function|const)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]));
  for (const m of src.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(",")) names.add(part.split(/\s+as\s+/).pop().trim());
  }
  return names;
})();

/** the plugin's own configuration keys, from package.json#cds.requires.cap2ui5
 *  (where they live since 0.2.0). `model` there is CAP's own key - the entry's
 *  CDS model - and not a setting of the plugin. Read the plugin's KNOWN list for
 *  settings with no package.json default. Never execute the checkout. */
const PLUGIN_OPTIONS = (() => {
  if (!haveApp) return null;
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(APP, "plugin", "package.json"), "utf8"));
    const own = pkg.cds?.requires?.cap2ui5;
    if (!own || typeof own !== "object") return null;
    const options = new Set(Object.keys(own).filter((k) => k !== "model"));
    const config = path.join(APP, "plugin", "lib", "config.js");
    if (fs.existsSync(config)) {
      const known = /const KNOWN\s*=\s*(\[[^\]]+\])/.exec(fs.readFileSync(config, "utf8"));
      if (known) for (const key of JSON.parse(known[1])) options.add(key);
    }
    return options;
  } catch { return null; }
})();

// ---- inventory of the framework's classes ---------------------------------
// From the ABAP @abap2ui5/node-runtime is transpiled from: runtime/downport
// in the checkout, or the src/ of an abap2UI5 checkout. Both z2ui5_cl_* and
// z2ui5_if_* land here. A name being present is not a recommendation, only a
// statement that it exists.
const classes = new Set();
if (haveUpstream) {
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { walk(p); continue; }
      const m = /^([a-z0-9_]+)\.(clas|intf)\.abap$/.exec(e.name);
      if (m && !e.name.includes(".testclasses.")) classes.add(m[1].toLowerCase());
    }
  };
  walk(CLASSES);
}

// ---- the pinned runtime release -------------------------------------------
/* The site names the runtime release in prose ("@abap2ui5/node-runtime 1.145.0"),
 * and the day the pin moves, every mention goes stale at once — the exact
 * defect class the path and class checks exist for, one level up. The ground
 * truth is the package the plugin hosts. Numbers that are NOT that pin live in
 * .verify-refs-ignore with a reason: historical upstream releases stay true
 * whatever the pin says, and UI5 numbers are not framework releases at all.
 * Two-part floors like 1.71 are UI5 talk and deliberately not matched. */
/* Read from the PLUGIN's dependency, not from runtime/package.json: that is the
 * repository's stand-in, whose committed version only moves when someone
 * assembles and commits it - it still said 1.145.0 after 0.4.0 pinned 1.146.0,
 * and every stale 1.145.0 on the site passed. What a reader installs is the
 * exact version plugin/package.json names. */
const VERSION_SOURCE = "plugin/package.json";
const PINNED_RELEASE = (() => {
  try {
    const spec = JSON.parse(fs.readFileSync(path.join(APP, VERSION_SOURCE), "utf8"))
      .dependencies?.["@abap2ui5/node-runtime"];
    return /^\d+\.\d+\.\d+$/.test(spec ?? "") ? spec : null;
  } catch { return null; }
})();

/* The PLUGIN's own version, for the same reason one level down. A deployment
 * page telling a reader to pin `"cap2ui5": "^0.1.0"` (the name then) is a claim about a
 * package that has to exist in that range - and it did not: the package
 * carried the placeholder 0.0.0 for as long as the page said ^0.1.0, so a
 * reader copying the line would have asked for a version npm could not
 * resolve (^0.1.0 does not match 0.0.x). Only the MAJOR.MINOR are compared,
 * because a caret range is exactly a claim about those. */
const PLUGIN_SOURCE = "plugin/package.json";
const PLUGIN_VERSION = (() => {
  try {
    return JSON.parse(fs.readFileSync(path.join(APP, PLUGIN_SOURCE), "utf8")).version ?? null;
  } catch { return null; }
})();
const CAP2UI5_DEP_RE = /"@cap2ui5\/cds-plugin"\s*:\s*"[~^]?(\d+\.\d+)\.[\dx]+"/g;
// The unscoped package `cap2ui5` is, since 0.3.0, only a deprecated placeholder
// on npm - a dependency on it installs nothing a reader can use, whatever its
// range.
const WITHDRAWN_DEP_RE = /"cap2ui5"\s*:\s*"[~^]?\d/g;
const minor = (v) => String(v).split(".").slice(0, 2).join(".");

if (LIST) {
  console.log(`${files.size} paths in ${APP}`);
  console.log(`${classes.size} framework classes/interfaces in ${CLASSES}`);
  console.log(`app ids (${appIds.size}): ${[...appIds].sort().join(", ")}`);
  console.log(`@cap2ui5/cds-plugin exports: ${PLUGIN_EXPORTS ? [...PLUGIN_EXPORTS].join(", ") : "NOT FOUND"}`);
  console.log(`plugin options: ${PLUGIN_OPTIONS ? [...PLUGIN_OPTIONS].join(", ") : "NOT FOUND"}`);
  console.log(`pinned runtime: ${PINNED_RELEASE ?? "NOT FOUND"}`);
  console.log(`plugin version: ${PLUGIN_VERSION ?? "NOT FOUND"}`);
  process.exit(0);
}

// ---- scan the docs --------------------------------------------------------
function markdownFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".vitepress") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) markdownFiles(p, out);
    else if (e.name.endsWith(".md")) out.push(p);
  }
  return out;
}

const problems = [];
const add = (file, line, msg) =>
  problems.push(`${path.relative(ROOT, file)}:${line}  ${msg}`);

// A backticked token that looks like a path INTO the cap2UI5 repository.
// Deliberately narrow: only the roots that repository actually has. `srv/`,
// `db/` and `app/` are NOT here — since the plugin, those are the READER's
// project, and checking them against this repo would flag correct prose.
const PATH_ROOTS = ["plugin/", "abap2js/", "agent/", "samples/", "examples/", "home/", "site/",
  "test/project/", "runtime/", "scripts/", "docs/adr/"];
const PATH_RE = /`([A-Za-z0-9_@./-]+\/[A-Za-z0-9_@./-]+)`/g;
const APP_START_RE = /app_start=([a-z0-9_]+)/gi;
const RELEASE_RE = /\b1\.\d{2,3}\.\d+\b/g;
// A backticked span that STARTS with a z2ui5 class name. It deliberately does
// not require the closing backtick to follow the identifier: the docs write
// `z2ui5_cl_xml_view.js`, `z2ui5_cl_util.register_app_dir(dir)` and
// `z2ui5_cl_xml_view=>factory( )`, and demanding a bare identifier meant every
// one of those mentions was invisible to this checker.
const CLASS_RE = /`(z2ui5_(?:cl|if|cx)_[a-z0-9_]+)(?![a-z0-9_])/gi;
// require("@cap2ui5/cds-plugin"), require("@cap2ui5/cds-plugin/lib/…"), and two
// dead packages: the port's `abap2UI5` and the plugin's own old name `cap2ui5`,
// a deprecated placeholder on npm since 0.3.0.
const PKG = "@cap2ui5/cds-plugin";
const REQUIRE_RE = /require\(\s*["'`](@cap2ui5\/cds-plugin|cap2ui5|abap2UI5)(?:\/([^"'`]+))?["'`]\s*\)/gi;
// `const { defineApp, t } = require("@cap2ui5/cds-plugin")` — the names, not just the path
const DESTRUCTURE_RE = /(?:const|let|var)\s*\{([^}]*)\}\s*=\s*require\(\s*["'`]@cap2ui5\/cds-plugin["'`]\s*\)/g;
// The same two claims in ES module form. `cds init --nodejs` makes an ES
// module project, where a require() in an app file fails the whole runtime
// boot — so the examples import, and an import line is the claim a reader
// copies. `import { a, b as c } from "@cap2ui5/cds-plugin"` names what must be
// exported; `import x from "@cap2ui5/cds-plugin/<sub>"` (any form) must land on
// a file.
const IMPORT_RE = /\bimport\s+(?:[^"'`;]*?\s+from\s+)?["'`](@cap2ui5\/cds-plugin|cap2ui5|abap2UI5)(?:\/([^"'`]+))?["'`]/gi;
const IMPORT_NAMES_RE = /\bimport\s*(type\s*)?\{([^}]*)\}\s*from\s*["'`]@cap2ui5\/cds-plugin["'`]/g;
// `cds.requires.cap2ui5.apps`, `cap2ui5.routes` in prose or a config block.
// Case matters and the flag is deliberately absent: `cap2ui5.Drafts` is the
// CDS ENTITY, which the docs name constantly and which is not an option at all.
// `cds.cap2ui5.<key>` is 0.1.0's place - still read, with a deprecation
// warning - so it is reported as the old place rather than checked.
const OPTION_RE = /`(cds\.(?:requires\.)?)?cap2ui5\.([a-z][a-z_]*)`/g;
// which app ids a PAGE defines itself: a page teaching an app may name it
const DEFINES_RE = /defineApp\(\s*["'`]([A-Za-z0-9_]+)["'`]/g;
// The published site by its host, and the four repositories that are
// directories of this one now. `cap2UI5/.github` (the organisation's profile)
// and `cap2UI5/cap2UI5` itself are not matched.
const SITE_HOST_RE = /https?:\/\/cap2ui5\.github\.io[^\s)"'>\]]*/gi;
const MOVED = { samples: "samples/", "samples-stack": "examples/stack/", docs: "site/", "cap2ui5.github.io": "home/" };
const MOVED_REPO_RE = /github\.com\/cap2UI5\/(samples-stack|samples|docs|cap2UI5\.github\.io)(?![\w.-])[^\s)"'>\]]*/gi;

// Tokens the docs use that are not claims about this repository — other
// repos' paths, files the reader creates, placeholder class names. Each is
// listed WITH A REASON in docs/.verify-refs-ignore, so an exception can be
// reviewed like any other statement rather than silently swallowing a defect.
const IGNORE = new Set(
  (fs.existsSync(path.join(DOCS, ".verify-refs-ignore"))
    ? fs.readFileSync(path.join(DOCS, ".verify-refs-ignore"), "utf8")
    : ""
  )
    .split("\n")
    .map((l) => l.split("#")[0].trim().toLowerCase())
    .filter(Boolean),
);

for (const file of markdownFiles(DOCS)) {
  const text = fs.readFileSync(file, "utf8");
  const lines = text.split("\n");
  const pageApps = new Set([...text.matchAll(DEFINES_RE)].map((m) => m[1].toLowerCase()));

  // Fenced code blocks show paths a reader will create, so the path check
  // stays out of them — but the imports and the `?app_start=` URLs in an
  // example are claims about the package like any other, and are checked.
  let inFence = false;
  lines.forEach((line, i) => {
    if (/^\s*```/.test(line)) { inFence = !inFence; return; }
    const n = i + 1;

    if (PLUGIN_VERSION) {
      for (const m of line.matchAll(CAP2UI5_DEP_RE)) {
        if (m[1] === minor(PLUGIN_VERSION) || IGNORE.has(`cap2ui5@${m[1]}`)) continue;
        add(file, n, `tells a reader to depend on ${PKG} ${m[1]}.x, but the package `
          + `is ${PLUGIN_VERSION} (${PLUGIN_SOURCE}) - nothing would resolve in that range`);
      }
    }

    // one site, one repository - in prose and in an example alike
    for (const m of line.matchAll(SITE_HOST_RE)) {
      if (IGNORE.has(m[0].toLowerCase())) continue;
      add(file, n, `links the published site by its host (${m[0]}) - the landing page and the gallery are `
        + `under the same base as these pages: write site:<path>, e.g. site:samples/`);
    }
    for (const m of line.matchAll(MOVED_REPO_RE)) {
      if (IGNORE.has(m[0].toLowerCase())) continue;
      add(file, n, `links the repository cap2UI5/${m[1]}, which is ${MOVED[m[1].toLowerCase()]} of cap2UI5/cap2UI5 now `
        + `(https://github.com/cap2UI5/cap2UI5/tree/main/${MOVED[m[1].toLowerCase()]})`);
    }

    for (const m of line.matchAll(WITHDRAWN_DEP_RE)) {
      add(file, n, `tells a reader to depend on "cap2ui5", which is only a deprecated placeholder on npm `
        + `- the package is "${PKG}"`);
    }

    // release numbers are claims wherever they stand, prose or example
    if (PINNED_RELEASE && file !== path.join(DOCS, "api", "generated.md")) { // generated by reference.mjs, the pin read from the manifest
      for (const m of line.matchAll(RELEASE_RE)) {
        if (m[0] === PINNED_RELEASE || IGNORE.has(m[0])) continue;
        add(file, n, `names release ${m[0]}, but the checkout pins ${PINNED_RELEASE} `
          + `(the @abap2ui5/node-runtime dependency in ${VERSION_SOURCE}) - update the prose, or add the number `
          + `to .verify-refs-ignore with the reason it stays`);
      }
    }

    for (const m of line.matchAll(APP_START_RE)) {
      const id = m[1].toLowerCase();
      if (appIds.has(id) || pageApps.has(id) || IGNORE.has(id)) continue;
      if (!haveApp) continue;
      add(file, n, `?app_start names an app nothing registers: ${m[1]} `
        + `(no defineApp("${m[1].toUpperCase()}") in the checkout or on this page)`);
    }

    if (inFence) {
      for (const m of [...line.matchAll(REQUIRE_RE), ...line.matchAll(IMPORT_RE)]) {
        const how = m[0].startsWith("import") ? "import" : "require";
        const pkg = m[1];
        const sub = m[2] || ``;
        const spec = `${pkg}${sub ? `/${sub}` : ``}`;
        if (/[*…]/.test(sub)) continue;                  // a shape, not an import
        if (IGNORE.has(spec.toLowerCase())) continue;
        if (pkg.toLowerCase() === "abap2ui5") {
          add(file, n, `${how} "${spec}" is the RETIRED port package - the plugin is `
            + `"${PKG}", and the framework's own classes are not importable`);
          continue;
        }
        if (pkg.toLowerCase() === "cap2ui5") {
          add(file, n, `${how} "${spec}" is the plugin's OLD name, only a deprecated placeholder on npm - `
            + `the package is "${PKG}"`);
          continue;
        }
        if (!haveApp || !sub) continue;                  // bare require checked below
        const target = path.join("plugin", sub.endsWith(".js") ? sub : `${sub}.js`);
        if (!files.has(target.split(path.sep).join("/"))) {
          add(file, n, `${how} "${spec}" resolves to ${target}, which does not exist`);
        }
      }
      const named = [
        ...[...line.matchAll(DESTRUCTURE_RE)].map((m) => ["require", m[1], ":", false]),
        ...[...line.matchAll(IMPORT_NAMES_RE)].map((m) => ["import", m[2], /\s+as\s+/, Boolean(m[1])]),
      ];
      for (const [how, list, alias, typesOnly] of named) {
        if (!PLUGIN_EXPORTS) continue;
        for (const raw of list.split(",")) {
          let name = raw.split(alias)[0].trim();
          // `import { type Client }`, `import type { Client }`: a name of the
          // declarations (index.d.ts), which index.js need not have
          const asType = typesOnly || /^type\s+/.test(name);
          name = name.replace(/^type\s+/, "");
          if (asType && PLUGIN_TYPES) {
            if (!name || PLUGIN_TYPES.has(name) || IGNORE.has(name.toLowerCase())) continue;
            add(file, n, `${how} type from "${PKG}" names ${name}, which plugin/index.d.ts does not export`);
            continue;
          }
          if (!name || PLUGIN_EXPORTS.has(name) || IGNORE.has(name.toLowerCase())) continue;
          add(file, n, `${how} from "${PKG}" names ${name}, which the package does not export `
            + `(it exports ${[...PLUGIN_EXPORTS].join(", ")})`);
        }
      }
      return;
    }

    for (const m of line.matchAll(PATH_RE)) {
      const p = m[1].replace(/^\.\//, "").replace(/\/$/, "");
      if (!PATH_ROOTS.some((r) => (p + "/").startsWith(r))) continue;
      if (IGNORE.has(p.toLowerCase())) continue;
      if (p.includes("*")) continue;             // globs describe a shape
      if (!haveApp || files.has(p)) continue;
      add(file, n, `path does not exist in cap2UI5: ${p}`);
    }

    for (const m of line.matchAll(OPTION_RE)) {
      if (!PLUGIN_OPTIONS) continue;
      if (m[1] === "cds.") {
        add(file, n, `cds.cap2ui5.${m[2]} is 0.1.0's place, deprecated - `
          + `the settings are under cds.requires.cap2ui5`);
        continue;
      }
      const key = m[2].toLowerCase();
      if (PLUGIN_OPTIONS.has(key) || IGNORE.has(`cap2ui5.${key}`)) continue;
      add(file, n, `cap2ui5.${m[2]} is not a plugin option `
        + `(plugin configuration defines ${[...PLUGIN_OPTIONS].join(", ")})`);
    }

    for (const m of line.matchAll(CLASS_RE)) {
      const cls = m[1].toLowerCase();
      if (line[m.index + m[0].length] === "*") continue;   // glob: a family, not a class
      // an app of this repository under an ABAP name: the samples, examples/stack
      if (!haveUpstream || classes.has(cls) || shippedApps.has(cls) || IGNORE.has(cls)) continue;
      add(file, n, `no such class or interface in the runtime's ABAP, and no app of this repository: ${m[1]}`);
    }
  });
}

// ---- internal anchors -----------------------------------------------------
// `vitepress build` validates that a linked FILE exists; it says nothing
// about the #fragment. A heading that gains or loses a backtick silently
// breaks every link into it, which is exactly how the four dead anchors in
// this repo happened — all of them into headings containing `code spans`.

/** VitePress' heading → slug rule, close enough for link checking. */
function slugify(heading) {
  return heading
    .trim()
    .replace(/[`*_~]/g, "")           // inline markup is dropped, not replaced
    .toLowerCase()
    .replace(/[^\w\- ]+/g, "")        // punctuation (including / and —) vanishes
    .replace(/ /g, "-");
}

/** anchors a page offers: every heading, plus explicit {#custom} ids */
function anchorsOf(file) {
  const out = new Set();
  let inFence = false;
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = /^#{1,6}\s+(.*)$/.exec(line);
    if (!m) continue;
    let heading = m[1];
    const custom = /\{#([\w-]+)\}\s*$/.exec(heading);
    if (custom) {
      out.add(custom[1]);
      heading = heading.slice(0, custom.index);
    }
    out.add(slugify(heading));
  }
  return out;
}

const anchorCache = new Map();
const anchorsFor = (file) => {
  if (!anchorCache.has(file)) anchorCache.set(file, anchorsOf(file));
  return anchorCache.get(file);
};

// relative links (./page#a, ../dir/page#a) AND same-page (#a)
const LINK_RE = /\]\((\.[^)\s]*?|)(#[^)\s]*?)(?:\s+"[^"]*")?\)/g;

for (const file of markdownFiles(DOCS)) {
  const lines = fs.readFileSync(file, "utf8").split("\n");
  lines.forEach((line, i) => {
    for (const m of line.matchAll(LINK_RE)) {
      const target = m[1];
      const hash = m[2].slice(1);
      if (!hash) continue;

      let page = target
        ? path.resolve(path.dirname(file), target)
        : file;                                    // same-page #anchor
      if (target && !page.endsWith(".md")) page += ".md";   // cleanUrls links
      if (!fs.existsSync(page)) continue;          // vitepress build covers this

      if (!anchorsFor(page).has(hash)) {
        add(file, i + 1, `dead anchor #${hash} in ${path.relative(DOCS, page)}`);
      }
    }
  });
}

if (problems.length) {
  console.error(`verify-refs: ${problems.length} stale reference(s)\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error(`\ncap2UI5: ${APP}\nthe framework's classes: ${haveUpstream ? CLASSES : "not checked - " + CLASSES + " is missing"}`);
  console.error(`The docs describe this checkout — update the prose, or the path/class moved.`);
  process.exit(1);
}

console.log(haveUpstream
  ? `verify-refs: OK — 0 stale references: every documented path, class, app id and option resolves`
  : `verify-refs: OK — 0 stale references among what was checked: paths, app ids and options. The framework's classes were NOT checked (see above)`);
