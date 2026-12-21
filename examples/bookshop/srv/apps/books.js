const cds = require("@sap/cds");
const { SELECT } = cds.ql;
const { defineScreen, t } = require("@cap2ui5/cds-plugin");
const view = require("../books-view");

const PAGE = 3; // small enough to page through the five seed books

async function load({ state: s, locals: { catalog } }, direction) {
  // The committed search and offset stay server-side. An edit in the
  // search box takes effect only on Search. Keep only one page in the draft.
  if (!direction) s.query = s.search.trim();
  const where = { title: { like: "%" + s.query + "%" } };
  const { Books } = catalog.entities;
  const count = await catalog.run(SELECT.one.from(Books).columns("count(*) as total").where(where));
  s.hits = Number(count.total);
  const last = Math.max(0, Math.ceil(s.hits / PAGE) - 1) * PAGE;
  s.offset = direction ? Math.max(0, Math.min(last, s.offset + direction * PAGE)) : 0;
  s.books = await catalog.run(SELECT.from(Books).columns("title", "author", "price")
    .where(where).orderBy("title", "ID").limit(PAGE, s.offset));
  s.previous = s.offset > 0;
  s.more = s.offset + PAGE < s.hits;
}

defineScreen("ZCL_JS_BOOKS", {
  state: () => ({
    search: "", query: "", offset: 0, hits: 0, more: false, previous: false,
    books: t.table({ title: "", author: "", price: t.packed(9, 2) }),
  }),
  locals: () => ({ catalog: cds.services.CatalogService }),
  view,
  events: {
    SEARCH: ctx => load(ctx, 0),
    NEXT: ctx => load(ctx, 1),
    PREVIOUS: ctx => load(ctx, -1),
    async ADD(ctx) {
      const { state, locals, client } = ctx;
      const title = state.search.trim();
      if (!title || title.length > 111) return client.message_toast_display("Enter a title of 1 to 111 characters");
      const book = await locals.catalog.send("addBook", { title });
      await load(ctx, 0);
      client.message_toast_display("added " + book.title);
    },
  },
  agent: { description: "Search the catalog and page through books", events: { ADD: "confirm" } },
});
