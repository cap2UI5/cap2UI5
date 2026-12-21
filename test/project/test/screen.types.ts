import { defineScreen, t } from "@cap2ui5/cds-plugin";

defineScreen("TYPED", {
  state: () => ({ query: "", rows: t.table({ title: "" }) }),
  locals: () => ({ search: async (title: string) => [{ title }] }),
  view({ client }) {
    // @ts-expect-error a local service cannot be bound as a draft attribute
    client._bind("search");
    return client._bind("query");
  },
  events: {
    async SEARCH({ state, locals }) {
      state.rows = await locals.search(state.query);
      // @ts-expect-error row type comes from the state factory
      state.rows.push({ title: 42 });
    },
  },
});
