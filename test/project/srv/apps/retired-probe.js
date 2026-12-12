// A TEST FIXTURE, not a demo app: it exists so nav.test.mjs can prove that the
// names the client no longer answers to throw an explaining error instead of
// quietly answering undefined. A guard rail that does not fire is worse than
// none - `if (client.isDisplay)` would simply be false on every roundtrip and
// the app would never render, with nothing saying why.
//
// It probes each kind: a 0.1.0 name (isDisplay, bind), the two that were gone
// before 0.1.0 (isInitial, modelUpdate) - and next to them a z2ui5_if_client
// method that left the interface with abap2UI5 1.151.0 and so left the client
// (view_model_update), the one that left it with 1.152.0 (_event_client), the
// one that left it after 1.152.0 and left the client ahead of the pinned
// runtime (window_bind_tab), and the one the client refuses
// (set_session_stateful).
const { defineApp } = require("@cap2ui5/cds-plugin");

const PROBES = {
  isDisplay: (client) => client.isDisplay,
  bind: (client) => client.bind("errors"),
  isInitial: (client) => client.isInitial,
  modelUpdate: (client) => client.modelUpdate(),
  view_model_update: (client) => client.view_model_update(),
  _event_client: (client) => client._event_client("POPUP_CLOSE"),
  window_bind_tab: (client) => client.window_bind_tab({ val: "errors", total: 0, event: "ROWS" }),
  set_session_stateful: (client) => client.set_session_stateful(true),
};

defineApp("ZCL_JS_RETIRED", class {
  errors = [{ probe: "", message: "" }];

  main(client) {
    this.errors = Object.entries(PROBES).map(([probe, run]) => {
      try {
        run(client);
        return { probe, message: "" };
      } catch (e) {
        return { probe, message: e.message };
      }
    });
    if (client.check_on_navigated()) {
      // bound, so the wire carries what each probe threw
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Page title="retired">` +
        `<List items="${client._bind("errors")}"><StandardListItem title="{PROBE}" description="{MESSAGE}"/></List>` +
        `</Page></mvc:View>`);
    }
  }
});

// The names the client does answer to, as the wire carries them -
// nav.test.mjs holds them to z2ui5_if_client's own: every method and constant
// of the interface, by its name, and nothing else.
defineApp("ZCL_JS_CLIENT_NAMES", class {
  names = [{ name: "", kind: "" }];

  main(client) {
    this.names = Object.entries(client).map(([name, v]) => ({ name, kind: typeof v }));
    client._bind("names");            // bound, so the wire carries them
  }
});
