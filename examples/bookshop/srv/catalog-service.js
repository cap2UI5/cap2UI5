const cds = require("@sap/cds");
const { INSERT } = cds.ql;

module.exports = class CatalogService extends cds.ApplicationService {
  init() {
    const { Books } = cds.entities("my.bookshop");
    this.on("addBook", async req => {
      const title = req.data.title?.trim();
      if (!title || title.length > 111) return req.reject(400, "Enter a title of 1 to 111 characters");
      const book = { ID: cds.utils.uuid(), title, author: "the app", stock: 1, price: 1 };
      await INSERT.into(Books).entries(book);
      return book;
    });
    return super.init();
  }
};
