import { defineApp } from "@cap2ui5/cds-plugin";

defineApp("COUNTER", class {
  count = 0;

  main(client) {
    if (client.check_on_navigated()) {
      client.view_display(`
        <mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
          <VBox alignItems="Center">
            <Title text="Clicks: ${client._bind("count")}"/>
            <Button text="Add one" type="Emphasized"
              press="${client._event("ADD")}"/>
          </VBox>
        </mvc:View>`);
    }
    if (client.check_on_event("ADD")) this.count++;
  }
});
