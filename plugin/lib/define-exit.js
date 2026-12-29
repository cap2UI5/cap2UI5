// defineExit — the framework's user exit, reachable from a CAP project.
//
//   const { defineExit } = require("@cap2ui5/cds-plugin");
//   defineExit({
//     onPage(cfg, ctx) { cfg.theme = "sap_horizon_dark"; },
//     onRoundtrip(cfg, ctx) { cfg.draft_exp_time_in_hours = 24; },
//   });
//
// WHY THIS EXISTS RATHER THAN THE FRAMEWORK'S OWN DISCOVERY
//
// Upstream finds the exit by asking the class repository which classes
// implement Z2UI5_IF_UI5_EXIT - SEO_INTERFACE_IMPLEM_GET_ALL on standard ABAP,
// XCO on cloud. open-abap has neither, so under the transpiled runtime that
// lookup raises and is swallowed by the CATCH cx_root around it:
// get_user_exit_class( ) answers the empty string with an exit class sitting
// in abap.Classes, and get_instance( ) hands back the shipped default - so
// nothing the exit governs (the Content-Security-Policy, the security
// headers, the UI5 bootstrap URL, the draft expiry, the CSRF gate) could be
// configured from a CAP project by discovery.
//
// So the host binds it instead of being discovered, through the seam the
// framework has for exactly that: z2ui5_cl_ui5_user_exit=>set_instance( ),
// "for a host that is not an SAP system". An exit installed there is called
// through the shipped exit, the way a customer exit is on a system - the
// defaults seeded first - and named by get_user_exit_class( ). The runtime's
// initialize( ) installs the shipped defaults the same way at boot
// (lib/runtime.js); this replaces them once the app modules have loaded.
const cds = require("@sap/cds");
const { isDeepStrictEqual } = require("node:util");
const { outside } = require("./turn");
const { registerClass, bound } = require("./abi");

const IF_NAME = "Z2UI5_IF_UI5_EXIT";
const LOG = cds.log("cap2ui5");

/** The exit a project registered, if any. One, deliberately: the exit decides
 *  the CSP and every security header, so "which one wins" must not depend on
 *  module load order. A second registration is an error, not a silent winner.
 *
 *  Kept on a global symbol, not in this module: an app package that brings
 *  its own nested copy of the plugin - a peer range that did not match -
 *  loads a second copy of this file, and an exit it registered there sat in
 *  that copy's variable while the copy CAP runs installed nothing, without a
 *  word. The registration is shared, and the second copy is named in the log
 *  (see below), since its apps are loaded by the wrong copy as well. */
const REGISTRY = (globalThis[Symbol.for("cap2ui5.exit")] ??= { pending: null });

const COPY = Symbol.for("cap2ui5.pluginCopy");
const home = require("path").resolve(__dirname, "..");
globalThis[COPY] ??= home;
if (globalThis[COPY] !== home) {
  LOG.warn(`a second copy of @cap2ui5/cds-plugin is loaded, from ${home}, beside the one in ` +
    `${globalThis[COPY]}. A package with apps names the plugin as a peer dependency, so that ` +
    `there is one; \`npm ls @cap2ui5/cds-plugin\` shows which package brought this one.`);
}

function defineExit(exit) {
  if (!exit || (typeof exit.onPage !== "function" && typeof exit.onRoundtrip !== "function")) {
    throw new Error("[cap2ui5] defineExit(exit): exit needs an onPage and/or an onRoundtrip method");
  }
  if (REGISTRY.pending) {
    throw new Error(
      "[cap2ui5] defineExit was called twice - only one user exit can be active, " +
        "because it decides the CSP and the security headers. Merge them into one.",
    );
  }
  REGISTRY.pending = exit;
  return exit;
}

/** the framework's `[{ n, v }]` tables, both directions */
const readPairs = (tab) => tab.array().map((r) => ({ n: String(r.get().n.get()), v: String(r.get().v.get()) }));
function writePairs(tab, rows) {
  tab.clear();
  for (const row of rows) {
    const line = tab.getRowType().clone();
    line.get().n.set(String(row.n));
    line.get().v.set(String(row.v));
    tab.append(line);
  }
}

const isTable = (v) => typeof v?.array === "function";
const isBool = (v) => typeof v?.getLength === "function" && v.getLength() === 1;

/** An ABAP config structure as a plain JS object: scalars as strings/numbers,
 *  `abap_bool` as a boolean, the two name/value tables as arrays of {n, v}. */
function unwrap(struct) {
  const out = {};
  for (const [k, v] of Object.entries(struct.get())) {
    if (isTable(v)) out[k] = readPairs(v);
    else if (typeof v.get() === "number") out[k] = v.get();
    else if (isBool(v)) out[k] = String(v.get()) === "X";
    else out[k] = String(v.get());
  }
  return out;
}

/** Write the object back. Only what CHANGED is assigned, so an exit that
 *  ignores a field leaves the framework's default exactly as it found it.
 *  Changed by VALUE: the hook may replace a table or change it in place. */
function rewrap(struct, before, after) {
  for (const [k, v] of Object.entries(struct.get())) {
    if (!(k in after) || isDeepStrictEqual(after[k], before[k])) continue;
    if (isTable(v)) writePairs(v, after[k] ?? []);
    else if (typeof v.get() === "number") v.set(Number(after[k]));
    else if (isBool(v)) v.set(after[k] ? "X" : " ");
    else v.set(String(after[k] ?? ""));
  }
}

function context(is_context) {
  if (!is_context) return { path: "", app_start: "", t_params: [] };
  const s = is_context.get();
  return {
    path: String(s.path.get()),
    app_start: String(s.app_start.get()),
    t_params: readPairs(s.t_params),
  };
}

/** Call one hook and copy the result back into the ABAP structure. A hook that
 *  raises fails the request: the exit is where a project tightens the
 *  Content-Security-Policy, the security headers and the CSRF gate, and
 *  answering with the framework's looser defaults instead - what it did -
 *  would serve a page without them whenever the hook's own configuration
 *  could not be read. */
async function run(hook, INPUT, name) {
  if (typeof hook !== "function") return;
  const cfg = INPUT.cs_config;
  const before = unwrap(cfg);
  // A deep copy: the hook changes cfg in place, and a push( ) into one of
  // its tables must not reach the arrays `before` holds, or the comparison
  // below sees no change.
  const after = structuredClone(before);
  const ctx = context(INPUT.is_context);
  try {
    // the project's code - it may await its own configuration - through
    // outside( ) (lib/turn.js): without the turn, where the runtime has it;
    // it touches nothing but `after`
    await outside(() => hook(after, ctx));
  } catch (e) {
    throw new Error(`[cap2ui5] user exit ${name} failed - the request is refused rather than answered without ` +
      `the configuration it sets: ${e?.message ?? e}`, { cause: e });
  }
  rewrap(cfg, before, after);
}

/** Bind the registered exit, once the runtime exists. Called from boot( ) after
 *  the app modules have loaded, because an exit is registered from one of them. */
async function installExit() {
  if (!REGISTRY.pending) return null;
  const exit = REGISTRY.pending;

  class ZCL_CAP2UI5_EXIT {
    async constructor_() { return this; }
    async z2ui5_if_ui5_exit$set_config_http_get(INPUT) { await run(exit.onPage, INPUT, "onPage"); }
    async z2ui5_if_ui5_exit$set_config_http_post(INPUT) { await run(exit.onRoundtrip, INPUT, "onRoundtrip"); }
  }

  registerClass(ZCL_CAP2UI5_EXIT, { name: "ZCL_CAP2UI5_EXIT", interfaces: [IF_NAME], replace: true });
  // the runtime installs it (setExit( ), its host contract): typed to the
  // interface, and never while a roundtrip is in the framework
  await bound().setExit(await new ZCL_CAP2UI5_EXIT().constructor_());
  return ZCL_CAP2UI5_EXIT;
}

/** tests only: forget the registration so a second scenario can register its own */
function resetExit() { REGISTRY.pending = null; }

module.exports = { defineExit, installExit, resetExit };
