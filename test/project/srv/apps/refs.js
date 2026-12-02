// A TEST FIXTURE: fields TYPE REF TO data, declared with t.ref( ). An ABAP
// app keeps a table it only knows at runtime behind a data reference and
// binds the data dereferenced, `_bind( mr_tab->* )`; the model node is then
// /MR_TAB/*, and the browser's edits of it come back there as well -
// `{ "MR_TAB": { "*": { "__delta": { … } } } }`. refs.test.mjs plays the
// browser's part on the wire. Inside main( ) a t.ref( ) field reads and
// writes as the data it points to.
const { defineApp, t } = require("@cap2ui5/cds-plugin");

defineApp("ZCL_JS_REFS", class {
  mr_tab = t.ref(t.table({ id: 0, text: "", done: false }));
  mr_name = t.ref("start");
  summary = "";

  main(client) {
    if (client.check_on_init()) {
      this.mr_tab = [{ id: 1, text: "one" }, { id: 2, text: "two" }, { id: 3, text: "three" }];
    }
    if (client.check_on_event("CHECK")) {
      this.summary = `${this.mr_name};` +
        this.mr_tab.map((r) => `${r.id}:${r.text}:${r.done ? "X" : ""}`).join(",");
      return;
    }
    if (client.check_on_event("ADD")) {
      this.mr_tab = [...this.mr_tab, { id: this.mr_tab.length + 1, text: "new" }];
      return;
    }
    if (client.check_on_navigated()) {
      client.view_display(`<mvc:View xmlns="sap.m" xmlns:mvc="sap.ui.core.mvc"><Page>
        <Input id="name" value="${client._bind("mr_name->*")}"/>
        <Text id="summary" text="${client._bind("summary")}"/>
        <Table id="items" items="${client._bind("mr_tab->*")}"><columns><Column/><Column/></columns>
          <items><ColumnListItem><cells><Input value="{TEXT}"/><CheckBox selected="{DONE}"/></cells></ColumnListItem></items></Table>
      </Page></mvc:View>`);
    }
  }
});
