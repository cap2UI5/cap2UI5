import assert from "node:assert/strict";
import { test } from "node:test";
import { control, defineApp, ViewBuilder } from "@cap2ui5/cds-plugin";
import { serve, viewXml, post } from "./server.mjs";
const s = serve();
test("typed controls preserve false attributes and escape text", async () => {
  defineApp("ZCL_CONTROL", class {
    main(client) {
      const root = ViewBuilder.factory().ele({ n:"View", ns:"mvc" })
        .a({ n:"xmlns:mvc", v:"sap.ui.core.mvc" }).a({ n:"xmlns", v:"sap.m" });
      control(root, "Button", { text: "A & B", enabled: false, icon: undefined });
      client.view_display(root.stringify());
    }
  });
  const result=await post(s.url,{app:"ZCL_CONTROL",user:"alice"});
  assert.match(viewXml(result), /text="A &amp; B".*enabled="false"/);
});
