const { defineApp } = require("./define-app");

// Optional JS/TS entry point. Keep the ABAP client and its lifecycle intact.
// Only state() becomes draft attributes. locals() runs afresh per roundtrip.
function defineScreen(name, { state, locals = () => ({}), view, events, agent }) {
  if (typeof state !== "function" || typeof view !== "function" || typeof locals !== "function")
    throw new TypeError("defineScreen needs state(), view() and optionally locals()");
  const handlers = new Map(Object.entries(events ?? {}));
  for (const [key, fn] of handlers) {
    if (!key || typeof fn !== "function") throw new TypeError("Invalid screen handler " + key);
  }
  return defineApp(name, class {
    constructor() {
      const fields = state();
      if (!fields || Object.getPrototypeOf(fields) !== Object.prototype ||
          ["main", "constructor", "__proto__"].some(k => Object.hasOwn(fields, k)))
        throw new TypeError("state() must return a plain record of app fields");
      Object.assign(this, fields);
    }
    async main(client) {
      const ctx = { state: this, locals: locals(), client };
      if (client.check_on_navigated()) {
        client.view_display(await view(ctx));
        return;
      }
      const handler = handlers.get(client.get_event());
      if (handler) await handler(ctx);
    }
  }, { agent });
}
module.exports = { defineScreen };
