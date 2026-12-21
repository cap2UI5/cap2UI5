# examples/bookshop

An ordinary CAP project with `@cap2ui5/cds-plugin` as a dependency. Everything
cap2UI5 adds is the dependency and the app modules in `srv/apps/`:

| file | shows |
|---|---|
| `srv/apps/hello.js` | the smallest app: one field, one event |
| `srv/apps/books.js` | event handlers, request-local dependencies and server-side paging |
| `srv/apps/builder.js` | a view built with `z2ui5_cl_ui5_view_builder`, as an ABAP app builds one |
| `srv/apps/pick.js` | navigation to another app and back, a popup, a nested view |

Open Books, then press Enter in the search box. An empty query returns
three of the five seed books. Next and Previous fetch a single page in
title and UUID order. Search commits a new filter. Add creates a book
using the current search text and refreshes the results.

- `srv/books-view.js` contains only the UI5 view.
- `srv/apps/books.js` loads data lazily through CatalogService. The selected
  page is bound. The query and offset remain in the draft. The service
  reference is request-local.
- `srv/catalog-service.cds` exposes the read-only Books projection and
  `addBook` action. Both UI and OData call the same service implementation
  in `srv/catalog-service.js`. It validates the title and assigns a UUID.

The example now uses UUID keys. Recreate an old disposable sample database
or migrate its keys before using the updated model. Existing consumers
that wrote directly to the Books projection must call addBook instead.

```bash
npm start            # from the repository root
```

In development CAP's mocked users apply - log in as `alice`. The start page
lists the apps.

The test suite does not run here: it runs in `test/project`, whose apps are
fixtures for the tests. `test/project/test/example.test.mjs` starts this
project and drives each app once, so the example cannot quietly break.
