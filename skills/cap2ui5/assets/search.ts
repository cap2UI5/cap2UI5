import { defineScreen, t } from "@cap2ui5/cds-plugin";

defineScreen("TITLE_SEARCH", {
  state: () => ({ query: "", rows: t.table({ title: "" }) }),
  locals: () => ({ titles: ["The Raven", "Jane Eyre", "Eleonora"] }),
  view: ({ client }) => `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
    <Page title="Books">
      <SearchField value="${client._bind("query")}" search="${client._event("SEARCH")}"/>
      <List items="${client._bind("rows")}"><StandardListItem title="{TITLE}"/></List>
    </Page>
  </mvc:View>`,
  events: {
    SEARCH({ state, locals }) {
      const term = state.query.trim().toLowerCase();
      state.rows = locals.titles.filter(s => s.toLowerCase().includes(term)).map(title => ({ title }));
    },
  },
});
