// An app that writes the project's own entity and then fails, or writes
// after its roundtrip was given up - for transaction.test.mjs: a roundtrip is
// one transaction, so neither write may stay.
const cds = require("@sap/cds");
const { setTimeout: sleep } = require("node:timers/promises");
const { INSERT } = cds.ql;
const { defineApp } = require("@cap2ui5/cds-plugin");

const write = (ID) => INSERT.into("my.bookshop.Books").entries({ ID, title: `tx ${ID}`, stock: 1 });

defineApp("ZCL_JS_TX", class {
  id = 0;
  ms = 0;

  async main(client) {
    if (client.check_on_navigated()) {
      client.view_display(
        `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Page title="tx">` +
        `<Input value="${client._bind("id")}"/><Input value="${client._bind("ms")}"/>` +
        `<Button text="Write" press="${client._event("WRITE")}"/></Page></mvc:View>`);
    } else if (client.check_on_event("WRITE")) {
      await write(this.id);
      client.message_toast_display(`wrote ${this.id}`);
    } else if (client.check_on_event("WRITE_THEN_THROW")) {
      await write(this.id);
      throw new Error("the app failed after it wrote");
    } else if (client.check_on_event("WRITE_LATE")) {
      await sleep(this.ms);
      await write(this.id);
    }
  }
});
