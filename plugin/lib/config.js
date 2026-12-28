// The plugin's settings, where SAP's own plugins keep theirs: in its entry
// under cds.requires - the same entry that contributes the model (index.cds),
// as change-tracking and data-inspector do it. So profiles, .cdsrc.json and
// CDS_REQUIRES_CAP2UI5_* environment variables work as for any CAP setting,
// and `cds.requires.cap2ui5: false` switches the whole plugin off, route and
// table alike - the switch CAP documents for its own cds.requires.queue.
//
//   "cds": { "requires": { "cap2ui5": {
//     "apps":   "srv/apps",                          the app modules
//     "roles":  ["authenticated-user"],              who may call, as @requires
//     "routes": ["/sap/bc/z2ui5", "/rest/root/z2ui5"],
//     "body_parser": { "limit": "10mb" },            optional, see below
//     "compression": false,                          gzip off - the runtime's compress( )
//     "timeout": 60000,                              ms an async main( ) may take; 0 or false: no limit
//     "max_values": 50000,                           values one roundtrip may carry; 0 or false: no limit
//     "agent": true                                  the MCP endpoint - @cap2ui5/agent, off by default
//   } } }
//
// 0.1.0 read a top-level cds.cap2ui5. It is no longer read, and its presence
// fails the start: ignored, its `requires` would fall back to the default
// role - access widened by an upgrade.
const cds = require("@sap/cds");


/** The shipped settings - package.json#cds.requires.cap2ui5, which CAP merges
 *  into cds.env before a project's own apply. */
const DEFAULTS = require("../package.json").cds.requires.cap2ui5;

/** A roundtrip carries the app's whole model, so a table of a few thousand
 *  rows is an ordinary request - express's 100kb default would refuse it. */
const DEFAULT_LIMIT = "10mb";

/** An async main( ) holds every other roundtrip of the process while it
 *  waits (cds-plugin.js, roundtrip( )) - a minute is past what a browser's
 *  user and most proxies in front wait for an answer. */
const DEFAULT_TIMEOUT = 60000;

/** How many values - objects, arrays, scalars - one roundtrip may carry
 *  (lib/budget.js). A model of a thousand rows of ten fields is 11,000; the
 *  framework's parser takes about five seconds for 50,000, with the process
 *  blocked. */
const DEFAULT_MAX_VALUES = 50000;

/** max_values, normalized: a count, or 0 - no limit. */
function maxValuesOf(value) {
  if (value === undefined || value === null) return DEFAULT_MAX_VALUES;
  if (value === false || value === 0) return 0;
  if (Number.isInteger(value) && value > 0) return value;
  throw new Error("[cap2ui5] cds.requires.cap2ui5.max_values is the number of values one roundtrip may carry - " +
    `0 or false for no limit - not ${JSON.stringify(value)}`);
}

/** The settings this plugin reads, and those CAP itself keeps in any
 *  cds.requires entry. Anything else is a misspelling - "timout", "limit"
 *  where body_parser.limit is meant - and fails the start: it would do nothing. */
const KNOWN = ["apps", "roles", "routes", "body_parser", "compression", "timeout", "max_values", "agent", "max_in_flight", "queue_timeout"];
const CAPS_OWN = ["model", "kind", "impl", "credentials", "vcap", "binding", "service"];

function unknownKeys(conf) {
  const unknown = Object.keys(conf).filter((k) => !KNOWN.includes(k) && !CAPS_OWN.includes(k) && !k.startsWith("["));
  if (conf.body_parser && typeof conf.body_parser === "object") {
    unknown.push(...Object.keys(conf.body_parser).filter((k) => k !== "limit").map((k) => `body_parser.${k}`));
  }
  if (unknown.length) {
    throw new Error(`[cap2ui5] cds.requires.cap2ui5 has ${unknown.map((k) => JSON.stringify(k)).join(", ")}, ` +
      `which the plugin does not know - it would do nothing. The settings are ${KNOWN.join(", ")} ` +
      "(body_parser holds limit).");
  }
}

/** timeout, normalized: the milliseconds an async main( ) may take, or 0 - no
 *  limit. Anything else fails the start: a limit that silently is none is
 *  worse than no setting. */
function timeoutOf(value) {
  if (value === undefined || value === null) return DEFAULT_TIMEOUT;
  if (value === false || value === 0) return 0;
  if (typeof value === "number" && Number.isFinite(value) && value > 0) return value;
  throw new Error("[cap2ui5] cds.requires.cap2ui5.timeout is the number of milliseconds an app's async main( ) " +
    `may take - 0 or false for no limit - not ${JSON.stringify(value)}`);
}

/**
 * The effective settings, or null when the plugin is switched off.
 * @param {object} [env] cds.env, or a stand-in for it in a test
 */
function config(env = cds.env) {
  if (env.cap2ui5 !== undefined) {
    throw new Error("[cap2ui5] cds.cap2ui5 is no longer read - move its settings to cds.requires.cap2ui5, " +
      "and `requires` to `roles` there (or `cds.requires.cap2ui5: false` to switch the plugin off)");
  }
  const own = env.requires?.cap2ui5;
  if (own === false) return null;
  const conf = { ...own };
  if (conf.require_overlap !== undefined) {
    throw new Error("[cap2ui5] cds.requires.cap2ui5.require_overlap is gone: every runtime this plugin runs on gives " +
      "the framework to the next roundtrip while one waits (outside( ), part of the runtime's host contract) - remove the setting");
  }
  unknownKeys(conf);
  if (conf.queue_timeout !== undefined && (!Number.isSafeInteger(conf.queue_timeout) || conf.queue_timeout < 0 || conf.queue_timeout > 2147483647))
    throw new Error("[cap2ui5] queue_timeout must be an integer between 0 and 2147483647 ms");
  if (conf.max_in_flight !== undefined && (!Number.isSafeInteger(conf.max_in_flight) || conf.max_in_flight < 0))
    throw new Error("[cap2ui5] max_in_flight must be a non-negative integer");
  // A route or a list of them. The shipped defaults are in cds.env already,
  // as CAP merges them; a stand-in for it in a test may leave them out, and
  // gets them here. An EMPTY list is a setting that cannot mean anything, and
  // is refused here, by its name.
  const routes = [].concat(conf.routes ?? DEFAULTS.routes);
  if (!routes.length) {
    throw new Error("[cap2ui5] cds.requires.cap2ui5.routes names no route to answer the roundtrip on - leave it " +
      `out for the defaults (${DEFAULTS.routes.join(", ")}), or name one`);
  }
  return {
    queueTimeout: conf.queue_timeout ?? 0,
    maxInFlight: conf.max_in_flight ?? 0,
    apps: conf.apps ?? DEFAULTS.apps,
    routes,
    // a role or a list of them, any one of which lets the user in - as with
    // @requires; "any" (CAP's pseudo role for everybody) and null let anybody in
    roles: [].concat(conf.roles ?? []),
    // Precedence as CAP gives it for a service: the setting for this endpoint,
    // then the global cds.server.body_parser.limit that applies to every
    // endpoint, then the plugin's default.
    limit: conf.body_parser?.limit ?? env.server?.body_parser?.limit ?? DEFAULT_LIMIT,
    // gzip unless switched off - for a proxy in front that compresses anyway;
    // with both on, the proxy finds the body compressed and leaves it alone
    compression: conf.compression !== false,
    // how long an async main( ) may hold the roundtrips behind it, in ms;
    // 0 - no limit (lib/app/timeout.js, within( ))
    timeout: timeoutOf(conf.timeout),
    // how many values one roundtrip may carry (lib/budget.js); 0 - no limit
    maxValues: maxValuesOf(conf.max_values),
    // the MCP endpoint agents operate apps through - null, the default, is
    // no route at all; anything else is @cap2ui5/agent's to read (its
    // lib/policy.js), and the start fails where that package is missing
    agent: conf.agent === undefined || conf.agent === null || conf.agent === false ? null : conf.agent,
  };
}

module.exports = { config, DEFAULT_LIMIT, DEFAULT_TIMEOUT, DEFAULT_MAX_VALUES };
