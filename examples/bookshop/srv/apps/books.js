const cds = require("@sap/cds");
const { SELECT } = cds.ql;
const { defineApp, t } = require("@cap2ui5/cds-plugin");
const view = require("../books-view");

const PAGE = 3; // small enough to page through the five seed books

defineApp("ZCL_JS_BOOKS", class {
  search = "";
  query = "";
  offset = 0;
  hits = 0;
  more = false;
  previous = false;
  books = t.table({ title: "", author: "", price: t.packed(9, 2) });

  async main(client) {
    if (client.check_on_navigated()) {
      client.view_display(view(client));
    } else if (client.check_on_event("SEARCH")) {
      await this.load(0);
    } else if (client.check_on_event("NEXT")) {
      await this.load(1);
    } else if (client.check_on_event("PREVIOUS")) {
      await this.load(-1);
    } else if (client.check_on_event("ADD")) {
      const title = this.search.trim();
      if (!title || title.length > 111) {
        client.message_toast_display("Enter a title of 1 to 111 characters");
        return;
      }
      // through the service: its authorization and its handler decide, not the app
      const book = await cds.services.CatalogService.send("addBook", { title });
      await this.load(0);
      client.message_toast_display("added " + book.title);
    }
  }

  // The committed search and the offset stay on the server: an edit in the
  // search box takes effect only on Search, and only one page is in the draft.
  async load(direction) {
    const catalog = cds.services.CatalogService;
    if (!direction) this.query = this.search.trim();
    const where = { title: { like: "%" + this.query + "%" } };
    const { Books } = catalog.entities;
    const count = await catalog.run(SELECT.one.from(Books).columns("count(*) as total").where(where));
    this.hits = Number(count.total);
    const last = Math.max(0, Math.ceil(this.hits / PAGE) - 1) * PAGE;
    this.offset = direction ? Math.max(0, Math.min(last, this.offset + direction * PAGE)) : 0;
    this.books = await catalog.run(SELECT.from(Books).columns("title", "author", "price")
      .where(where).orderBy("title", "ID").limit(PAGE, this.offset));
    this.previous = this.offset > 0;
    this.more = this.offset + PAGE < this.hits;
  }
}, { agent: { description: "Search the catalog and page through books", events: { ADD: "confirm" } } });
