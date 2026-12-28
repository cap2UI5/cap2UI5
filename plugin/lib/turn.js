// The one turn in the framework, and giving it away - both the runtime's
// (@abap2ui5/node-runtime: exclusive( ) and outside( ), srv/turn.mjs).
//
// The framework keeps a request's state in class data, so one request is in
// it at a time: exclusive( ). outside( fn ) runs fn WITHOUT that turn, so the
// I/O a roundtrip waits for - the draft store's queries, an async main( ),
// the project's exit hooks - does not hold every other user's roundtrip; the
// runtime puts the request's state aside and brings it back. fn gets
// within( g ) to call the framework in between, in its own roundtrip's state.
//
// Both are part of the runtime's host contract (HOST_API, lib/runtime.js), so
// there is no second path here for a runtime without them.
const { AsyncLocalStorage } = require("node:async_hooks");

const { bound } = require("./abi");               // the booted runtime, one per process
const roundtrip = new AsyncLocalStorage();

/** fn in the framework, one at a time per process: the route's roundtrip,
 *  and what calls the framework outside one - purgeDrafts( ) from a job. The
 *  framework's statics (the user exit's context) are the current request's;
 *  inside a roundtrip fn has the turn already, and waiting for it would wait
 *  for itself. */
function inFramework(fn) {
  if (roundtrip.getStore()) return Promise.resolve().then(fn);
  return bound().exclusive(() => roundtrip.run(true, fn));
}

/** @template T @param {(within: (g: () => any) => Promise<any>) => T | Promise<T>} fn @returns {Promise<T>} */
const outside = (fn) => bound().outside(fn);

module.exports = { outside, inFramework };
