// outside( ) - the runtime's (@abap2ui5/node-runtime, srv/turn.mjs), where it
// has one: run fn WITHOUT the one turn in the framework, so the I/O a
// roundtrip waits for - the draft store's queries, an async main( ), the
// project's exit hooks - does not hold every other user's roundtrip. fn gets
// within( g ) to call the framework in between, in its own roundtrip's state.
//
// A runtime without it (1.152.0 and before) keeps the turn for the whole
// roundtrip, as it always did: fn just runs, and within( g ) is g.
const { AsyncLocalStorage } = require("node:async_hooks");

const keep = (fn) => Promise.resolve().then(() => fn((g) => Promise.resolve().then(g)));
let impl = keep;
let exclusive = (fn) => Promise.resolve().then(fn);
const roundtrip = new AsyncLocalStorage();

/** the runtime booted - lib/runtime.js boot( ) */
function bindTurn(host) {
  if (typeof host?.exclusive === "function") exclusive = host.exclusive;
  impl = typeof host?.outside === "function" ? host.outside : keep;
  return typeof host?.outside === "function";
}

/** fn in the framework, one at a time per process: the route's roundtrip,
 *  and what calls the framework outside one - purgeDrafts( ) from a job. The
 *  framework's statics (the user exit's context) are the current request's;
 *  inside a roundtrip fn has the turn already, and waiting for it would wait
 *  for itself. */
function inFramework(fn) {
  if (roundtrip.getStore()) return Promise.resolve().then(fn);
  return exclusive(() => roundtrip.run(true, fn));
}

/** @template T @param {(within: (g: () => any) => Promise<any>) => T | Promise<T>} fn @returns {Promise<T>} */
const outside = (fn) => impl(fn);

/** whether a roundtrip gives the turn away while it waits - the runtime has outside( ) */
const givesTurn = () => impl !== keep;

module.exports = { outside, bindTurn, givesTurn, inFramework };
