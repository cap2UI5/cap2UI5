// What a tenant's user types, kept in the draft between two roundtrips.
const { defineApp } = require("@cap2ui5/cds-plugin");

defineApp("ZCL_FIXTURE_NOTE", class {
  note = "";

  main(client) {
    if (client.check_on_navigated()) {
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><Input value="${client._bind("note")}"/></mvc:View>`);
      return;
    }
    if (client.check_on_event("SHOW")) client.message_toast_display(`note: ${this.note}`);
  }
});
