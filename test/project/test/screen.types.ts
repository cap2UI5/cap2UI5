import { defineScreen, t, control, ViewBuilder } from "@cap2ui5/cds-plugin";

defineScreen("TYPED", {
  state: () => ({ query: "", rows: t.table({ title: "" }) }),
  locals: () => ({ search: async (title: string) => [{ title }] }),
  view({ client }) {
    // @ts-expect-error a local service cannot be bound as a draft attribute
    client._bind("search");
    const root = ViewBuilder.factory().ele("VBox");
    control(root, "SearchField", { value: client._bind("query"), search: client._event("SEARCH") });
    // @ts-expect-error handler name is inferred from events
    client._event("SERACH");
    // @ts-expect-error the search event belongs to SearchField
    control(root, "Button", { search: "X" });
    return root.stringify();
  },
  events: {
    async SEARCH({ state, locals }) {
      state.rows = await locals.search(state.query);
      // @ts-expect-error row type comes from the state factory
      state.rows.push({ title: 42 });
    },
  },
});
