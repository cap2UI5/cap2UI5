// An app that calls the transpiled client itself (client.raw) - for
// turn.test.mjs: after an await of main( ), and from a roundtrip that is over.
const { setTimeout: sleep } = require("node:timers/promises");
const { defineApp } = require("@cap2ui5/cds-plugin");

const text = (s) => new abap.types.String().set(s);
let kept = null;                                        // client.raw of an earlier roundtrip

defineApp("ZCL_JS_RAW", class {
  async main(client) {
    if (client.check_on_navigated()) {
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Page title="raw"/></mvc:View>`);
    } else if (client.check_on_event("KEEP")) {
      kept = client.raw;
      client.message_toast_display("kept");
    } else if (client.check_on_event("AFTER_AWAIT")) {
      await sleep(20);
      await client.raw.z2ui5_if_client$message_toast_display({ text: text("via raw") });
    } else if (client.check_on_event("STALE")) {
      try {
        await kept.z2ui5_if_client$message_toast_display({ text: text("from the past") });
        client.message_toast_display("not refused");
      } catch (e) {
        client.message_toast_display(e.message);
      }
    }
  }
});
