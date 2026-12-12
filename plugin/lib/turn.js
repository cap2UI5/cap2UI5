// outside( ) - the runtime's (@abap2ui5/node-runtime, srv/turn.mjs), where it
// has one: run fn WITHOUT the one turn in the framework, so the I/O a
// roundtrip waits for - the draft store's queries, an async main( ), the
// project's exit hooks - does not hold every other user's roundtrip. fn gets
// within( g ) to call the framework in between, in its own roundtrip's state.
//
// A runtime without it (1.152.0 and before) keeps the turn for the whole
// roundtrip, as it always did: fn just runs, and within( g ) is g.
const keep = (fn) => Promise.resolve().then(() => fn((g) => Promise.resolve().then(g)));
let impl = keep;

/** the runtime booted - lib/runtime.js boot( ) */
function bindTurn(host) {
  if (typeof host?.outside === "function") impl = host.outside;
  return typeof host?.outside === "function";
}

/** @template T @param {(within: (g: () => any) => Promise<any>) => T | Promise<T>} fn @returns {Promise<T>} */
const outside = (fn) => impl(fn);

/** whether a roundtrip gives the turn away while it waits - the runtime has outside( ) */
const givesTurn = () => impl !== keep;

module.exports = { outside, bindTurn, givesTurn };
