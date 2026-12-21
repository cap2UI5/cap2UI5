# @cap2ui5/cds-plugin

[![CI](https://github.com/cap2UI5/cap2UI5/actions/workflows/ci.yml/badge.svg)](https://github.com/cap2UI5/cap2UI5/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@cap2ui5/cds-plugin)](https://cap2ui5.github.io/docs/guide/versions)

**Stable 0.10.0.** Use the [installation guide](https://cap2ui5.github.io/docs/guide/versions)
for the plugin, optional translator and agent. [Try the playground](https://cap2ui5.github.io/samples/).


**[abap2UI5](https://github.com/abap2UI5/abap2UI5) as a CAP plugin.** Build
SAPUI5 apps inside your CAP backend, as plain JavaScript classes — no frontend
project, no `manifest.json`, no second build pipeline.

The framework underneath is not a port: it is abap2UI5's own ABAP, downported
and transpiled by `@abaplint/transpiler` over open-abap and published by
abap2UI5 as `@abap2ui5/node-runtime`. Its drafts are a CDS entity in your database, under your
authorization; your apps read your entities with `cds.ql`.

> **Pre-release.** The plugin is tested end to end (wire, restart, concurrency,
> browser) but the API can still move before 1.0.

## Install

```bash
npm i @cap2ui5/cds-plugin
cds add cap2ui5      # optional: a first app in srv/apps/hello.js
```

Up to 0.2.0 the package was called `cap2ui5`. A project that has it swaps
it - `npm rm cap2ui5 && npm add @cap2ui5/cds-plugin` - and its app modules
require `@cap2ui5/cds-plugin`; everything it configured keeps its name.

Requires Node.js 22 or later and `@sap/cds` 9 or 10 (CI tests both, on
Node 22 and 24).

That is the installation. On the next `cds serve` the roundtrip route
(`/rest/root/z2ui5`, `/sap/bc/z2ui5`) exists - its page carries the whole UI5
frontend - and
`cds deploy` creates `cap2ui5.Drafts` next to your own entities. Your
`server.js`, if you have one, is untouched.

## An app is one file

```js
// srv/apps/books.js
import cds from "@sap/cds";
import { defineApp, t } from "@cap2ui5/cds-plugin";

const { SELECT } = cds.ql;

defineApp("BOOKS", class {
  search = "";
  books  = t.table({ ID: "", title: "", author: "", price: t.packed(9, 2) });

  async main(client) {                  // async only because THIS app does I/O
    if (client.check_on_navigated()) {
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m" displayBlock="true" height="100%">
        <Page title="Books">
          <SearchField value="${client._bind("search")}" search="${client._event("SEARCH")}"/>
          <Table items="${client._bind("books")}"> … <Text text="{TITLE}"/> … </Table>
        </Page></mvc:View>`);
    } else if (client.check_on_event("SEARCH")) {
      const { Books } = cds.entities("my.bookshop");
      this.books = await SELECT.from(Books).where`title like ${"%" + this.search + "%"}`;
      client.message_toast_display(`${this.books.length} found`);
    }
  }
});
```

**What a read is checked against.** The app above reads the entity straight
from the database, as a service's own handler does: no service's `@requires`
or `@restrict` is asked, and whoever may open the app - the `roles` under
[Configure](#configure) - reads the table. Where a service guards the data,
read through the service, and CAP checks its authorization for the user of
the roundtrip, as for an OData call:

```js
const srv = await cds.connect.to("AdminService");          // @requires: 'admin'
try {
  this.books = await srv.run(SELECT.from(srv.entities.Books));
} catch (e) {
  if (Number(e.code ?? e.status) !== 403) throw e;
  client.message_box_display("You are not allowed to read the books");
}
```

Both are measured in the repository's `test/project/test/service.test.mjs`.

`cds watch` prints the address of every app of the project, one line for
each package that brings apps (see [Apps from a package](#apps-from-a-package)),
and the user to log in as:

```
[cap2ui5] - BOOKS             http://localhost:4004/sap/bc/z2ui5?app_start=BOOKS
[cap2ui5] - @cap2ui5/samples  71 apps - listed on CAP's start page, http://localhost:4004/
[cap2ui5] - development login: alice (empty password)
```

Only in development; a production profile prints neither. CAP's start page
at `/` lists the same addresses under "Web Applications".

A project from `cds init` + `cds add nodejs` is an ES module project, hence
`import`. In a CommonJS project, or in a `.cjs` file,
`require("@cap2ui5/cds-plugin")` returns the same names.

## Event handlers in JavaScript and TypeScript

Use `defineScreen` for screens with a view and named events. It uses
`defineApp` and passes the same client through. The view runs on first
navigation and on return. Other roundtrips dispatch one matching event.
A screen that needs to control that order can use `defineApp` directly.

```ts
import { defineScreen } from "@cap2ui5/cds-plugin";

defineScreen("COUNTER", {
  state: () => ({ clicks: 0 }),
  locals: () => ({ started: Date.now() }),
  view: ({ client }) => `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
    <Button text="${client._bind("clicks")}" press="${client._event("INC")}"/>
  </mvc:View>`,
  events: {
    INC({ state, locals, client }) {
      state.clicks++;
      client.message_toast_display(String(Date.now() - locals.started) + " ms");
    },
  },
});
```

Compile TypeScript to JavaScript before loading the app. Declare lowercase
draft fields in `state()`. Use `locals()` for fresh per-request dependencies
or scratch data. Locals are never registered as fields. The optional
`agent` policy works as it does on `defineApp`.

## The client is `z2ui5_if_client`, by its own names

`main( client )` receives what an ABAP app's `z2ui5_if_app~main( client )`
receives, spelled the JavaScript way: `client->check_app_prev_stack( )` is
`client.check_app_prev_stack()`. A method's preferred parameter is its one
positional argument, and parameters by name are one object with the ABAP
names. The constants are there too. So an ABAP app ports line by line, and
[abap2UI5's documentation](https://abap2ui5.github.io/docs/) of a method is
the documentation of the JavaScript one.

| ABAP | JavaScript |
|---|---|
| `client->check_on_navigated( )` | `client.check_on_navigated()` |
| ``client->check_on_event( `GO` )`` | `client.check_on_event("GO")` |
| `client->get_event_arg( 1 )` | `client.get_event_arg(1)` |
| `client->_bind( name )`, `_bind( s_order-customer )` | `client._bind("name")`, `client._bind("s_order-customer")` |
| `client->_bind( mr_tab->* )` (`mr_tab TYPE REF TO data`) | `client._bind("mr_tab->*")` (`mr_tab = t.ref(…)`) |
| `client->_bind( val = t_tab path = abap_true )` | `client._bind({ val: "t_tab", path: true })` |
| ``client->nav_app_call( app = NEW zcl_other( ) tag = `detail` )`` | `client.nav_app_call({ app: "ZCL_OTHER", tag: "detail" })` |
| ``client->timer_set( event = `POLL` delay_ms = 5000 )`` | `client.timer_set({ event: "POLL", delay_ms: 5000 })` |
| ``client->_event( val = `GO` t_arg = VALUE #( ( `x` ) ) )`` | `client._event({ val: "GO", t_arg: ["x"] })` |
| `client->follow_up_action( val = z2ui5_if_client=>cs_event-set_title t_arg = … )` | `client.follow_up_action({ val: z2ui5_if_client.cs_event.set_title, t_arg: [ … ] })` |
| `client->view_display( view->stringify( ) )` | `client.view_display(view.stringify())` |
| ``client->message_box_display( text = … type = `error` )`` | `client.message_box_display({ text: …, type: "error" })` |
| `client->nav_app_call( NEW zcl_other( ) )` | `client.nav_app_call("ZCL_OTHER")` |
| `client->nav_app_leave( event = … r_data = … )` | `client.nav_app_leave({ event, r_data })` |
| `client->get( )-r_event_data` | `client.get().r_event_data` |

Every method of the interface is there under its name - `nav.test.mjs` holds
the client to the interface, so none is missing and none is invented. The
constants are read from the runtime, and so is which of them there are:
abap2UI5's page transitions - `cs_transition`, and `view_display( )`'s
`transition` and `transition_back` - come with abap2UI5 1.146.0, so the
runtime this version pins (1.152.0) has them; on an older runtime (1.145.0,
by an `overrides`) a call that sets one is refused, naming the runtime,
rather than dropped unseen:

```js
client.view_display({ val: view.stringify(), transition: client.cs_transition.slide });
```

The same holds for a method: the client has exactly the methods the
interface of the hosted runtime has. abap2UI5 1.151.0 added
`check_on_nav_back( )`, `get_nav_tag( )`, `check_nav_pending( )`,
`get_start_param( )`, `timer_set( )` and `timer_stop( )`, and took
`window_get_row( )`, `_bind_edit( )` and the obsolete `*_model_update( )`
away; 1.152.0, which this version pins, took `_event_client( )` away -
`follow_up_action( )` in a view attribute is the same handler. So the client
has the six and lacks the others, as an ABAP app on 1.152.0 does.

**`window_bind_tab( )` is not there.** abap2UI5 removed the windowed table
after 1.152.0, and the client does not offer it any more - on the pinned
1.152.0 either, whose interface still declares it; that one name is the
exception `nav.test.mjs` carries until the pin moves. A large result is
paged by the app: bind the rows the screen shows with `_bind( )` and read the
next page on an ordinary event.

What is JavaScript's own, and why:

- **A field is bound by its name**, `client._bind("name")`: ABAP's `_bind( )`
  finds the attribute by reference, which a JavaScript value cannot carry. A
  cell of a table is `{ val: column, tab: "t_tab", tab_index: 2 }`.
- **Some answers come after `main( )`.** The framework's calls are
  asynchronous here, so `main( )` stays synchronous by resolving what it can
  before it runs and the rest after it: what `_event( )`, a `_bind( )` with
  options, and `follow_up_action( )` in a view attribute return is a
  placeholder that becomes the wire after `main( )` - embed it as it is. An
  `async main` works as well, for an app that does I/O. A call made after
  `main( )` that fails - a name `nav_app_call( )` does not know, a row
  `_bind( )` does not find - names the line of `main( )` that made it.
- **`client.get_start_param( name )`** answers the framework's own lookup -
  the URL query, the launchpad's startupParameters, the intent's query - for
  every name those three carry, asked before `main( )` runs - the first 64
  of them: the framework reads the query again per name, before
  `timeout` applies, so a URL of thousands would hold every roundtrip.
- **Two answers are asynchronous: `await client.get_app( id )` and
  `await client.app_state_get_href( )`.** The first reads the app behind a
  draft id from the draft store - its fields read as plain values and can be
  written, `app.backend_event = "…"`, then `client.nav_app_leave(app)`. The
  second has the framework mark the draft the link names as one to keep.
  Without the `await` either one throws and says so, rather than leave
  `[object Promise]` in a field. `main( )` is `async` for them.
- **`client.nav_app_call( app, fields )`** presets the called app's fields,
  what an ABAP app does between `NEW` and `nav_app_call( )`.
- `client.set_session_stateful( )` is not supported and throws.
  (A transpiled ABAP app can go stateful: its session is kept per CAP user,
  in the process - a restart or a second instance loses it.)
  `client.raw` is the transpiled `z2ui5_if_client` itself, asynchronous.

**`check_on_navigated( )`, not `check_on_init( )`, is the render branch.**
`check_on_init( )` is the first roundtrip of *this app instance*;
`check_on_navigated( )` is also true every time the app gets the screen back
— a called app leaving, a value help closing, a bookmark restored.

**State:** strings, numbers, booleans, `t.packed(l, d)`, `t.char(n)`, `t.numc(n)`, `t.date()`, `t.time()`, a plain
object (a structure), `t.table({ …one row… })` — and those nest, up to 8
levels. Component names are UPPERCASE in the model. The whole instance is
persisted to `cap2ui5.Drafts` after every roundtrip and rebuilt before the
next, so state survives a restart. As in ABAP, only what the app **binds** is
part of the model: a field goes to the browser, and the browser can write it,
once `main( )` has bound it with `client._bind( )` (or `_bind_path( )`, a
component or a cell of it) - and stays bound for the rest of the session. A field no view binds - a price, a role flag, a counter -
stays on the server, in the draft; a MODEL the browser sends for it is
ignored. A helper that needs the client gets it as an ABAP app does,
`this.client = client` in `main( )`, without declaring it as a field.

A field is an ABAP attribute, so **its name is lower case** - `is_admin`, not
`isAdmin`, which `defineApp( )` refuses: ABAP names are not case-sensitive and
the runtime reads the attribute by its lower-case name. A structure's
components and the app's methods may be camelCase. `main( )` and its helpers
run on a proxy that reads the fields as plain values, which a `#private`
member does not reach - using one is refused with a message; a plain field
is private enough, as it is not sent to the browser unless it is bound.
`t.bool( )` reads as a boolean, `t.char(n)` without its padding and
`t.float( )` as a number, as the plain `true`, `""` and `0.5` do. `t.date( )`
and `t.time( )` store and read `YYYYMMDD` and `HHMMSS`, as ABAP does, and
take a `cds.Date`'s `YYYY-MM-DD` and a `cds.Time`'s `HH:MM:SS` as well; the
model carries both as ISO, as the framework serializes a D and a T. `null` and
`undefined` clear a field, as `CLEAR` does; a value a field cannot take - a
text into a number, a string into a table, a JavaScript `Date` into a
`t.date( )` - is refused with the field's name.

**A field `TYPE REF TO data`** is `t.ref( … )` of the type it points to:
`mr_tab = t.ref(t.table({ id: 0, text: "" }))`, or `t.ref("start")` with an
initial value. The constructor creates the data, and inside `main( )` the
field reads and writes as that data - `mr_tab->*`. It is bound dereferenced,
as `_bind( mr_tab->* )` binds it: `client._bind("mr_tab->*")` answers
`{/MR_TAB/*}`. The browser's edits come back at that node, and the
draft keeps the data behind the reference. A reference bound without
`->*`, and a component of the data behind one, are refused.

**Types:** the package ships TypeScript declarations (`index.d.ts`). In a
JavaScript app, annotate the client for completion and checked field names:
`/** @param {import("@cap2ui5/cds-plugin").Client<{ search: string }>} client */`.

## Building a view with `z2ui5_cl_ui5_view_builder`

A view is built the way an ABAP app builds one, with abap2UI5's own view
builder, under its own name and called as the client is:

```js
const { defineApp, z2ui5_cl_ui5_view_builder } = require("@cap2ui5/cds-plugin");

defineApp("HELLO", class {
  name = "";

  main(client) {

    if (client.check_on_navigated()) {

      const view = z2ui5_cl_ui5_view_builder.factory()
          .ele({ n: "View", ns: "mvc" })
              .a({ n: "xmlns", v: "sap.m" })
              .a({ n: "xmlns:mvc", v: "sap.ui.core.mvc" })

              .ele("Shell")
                  .ele("Page")
                      .a({ n: "title", v: "Hello" })

                      .tag("Input")
                          .a({ n: "value", v: client._bind("name") })
                      .tag("Text")
                          .a({ n: "text", t: "{shown as typed}" })
                      .tag("Button")
                          .a({ n: "text", v: "Go" })
                          .a({ n: "press", v: client._event("GO") });

      client.view_display(view.stringify());

    } else if (client.check_on_event("GO")) {

      client.message_box_display(`Hello ${this.name}`);

    }

  }
});
```

| | |
|---|---|
| `z2ui5_cl_ui5_view_builder.factory()` | an empty root; open the `mvc:View` and declare its `xmlns` yourself |
| `ele(n)`, `ele({ n, ns })` | add a child element and descend into it |
| `tag(n)`, `tag({ n, ns })` | add a child element and stay: the form for a leaf |
| `a({ n, v })`, `a({ n, b })`, `a({ n, t })` | an attribute on the element the chain points at: the child just added, or the node itself while it has none. Exactly one of `v` (written as it is: bindings, events, constant text), `b` (a boolean, rendered `true`/`false`) and `t` (text rendered literally, so a `{` in user input is shown rather than read as a binding) |
| `end()` | ascend to the parent |
| `stringify()` | the XML - rendered after `main( )`, so hand it to `view_display( )` as it is; outside an app, `await` it |
| `z2ui5_cl_ui5_view_builder.escape_literal(val)` | the literal escaping of `t`, for one part of a value that also carries a binding |

The chain is recorded while `main( )` runs and rendered after it, by the
transpiled `z2ui5_cl_ui5_view_builder` the runtime carries. The XML, its
escaping and its refusals (an `end()` past the root, a duplicate attribute, an
invalid name) are therefore exactly those of the same chain in an ABAP app. A
refusal answers the roundtrip with the framework's error, naming the app.
`ViewBuilder` is the same class, for code that prefers a JavaScript name.

<!-- the section's anchor while it was titled `npx cap2ui5 abap2js`: the
published README of @cap2ui5/samples 0.1.0 links to it -->
<a id="an-abap-app-translated-npx-cap2ui5-abap2js"></a>

## An ABAP app, translated: `cap2ui5 abap2js`

Because the client and the view builder are abap2UI5's own, an abap2UI5 app
class translates into a cap2UI5 app line for line. The translator is its own
package, [`@cap2ui5/abap2js`](../abap2js/README.md), so that the ABAP parser
it needs is not installed with every project that serves apps:

```bash
npm add -D @cap2ui5/abap2js
npx --no-install cap2ui5 abap2js src/z2ui5_cl_my_app.clas.abap --out srv/apps
```

## Apps from a package

A package can bring apps with it: add it to the project, and its apps run
beside the project's own - as abap2UI5's samples run in the system they are
pulled into. `npm add @cap2ui5/samples` does exactly that with abap2UI5's
samples.

The package says where its app modules are, in its `package.json`, and names
the plugin as a peer dependency, so that its apps and the project's run on
the same one:

```json
"cap2ui5": { "apps": "srv/apps" },
"peerDependencies": { "@cap2ui5/cds-plugin": "^0.10.0" }
```

The range moves in lockstep with the plugin's minor version, and stays that
narrow on purpose: `^0.10.0` is 0.10.x only, and while the plugin is 0.x a
minor release may break the API an app is written against (the CHANGELOG
says so, and the release after 0.3.1 did: only bound fields are sent to
the browser, and a camelCase field is refused). A range like `>=0.10.0 <1` would let npm install
a plugin the package's apps have never run on, and they would break where
they are used instead of at `npm install`. So a package with apps publishes
a release for each plugin minor, with the range that names it; from 1.0 on,
`^1.0.0` is the range to use. A range the project's plugin does not satisfy
makes npm refuse the install or bring a second, nested copy of the plugin -
which the log names.

The plugin finds such a package the way CAP finds its plugins: among the
project's `dependencies`, and outside production (`NODE_ENV` other than
`production`) among its `devDependencies` too - so `npm add -D` brings a
package's apps to development only. Its directory is loaded like the
project's own apps directory, after it, and the log names every package it
loaded apps from. An app of a name the project has already stays the
project's, and the log says so. A directory outside the package, or one the
installed package does not have - a `files` entry forgotten - is skipped with
a warning.

## Agents: the MCP endpoint

AI agents - Claude Code, any client that speaks the
[Model Context Protocol](https://modelcontextprotocol.io) over HTTP - can
operate the project's apps through the app's own `main( )`, as the CAP user
who calls. The endpoint is the package
[`@cap2ui5/agent`](../agent/README.md), off until the project adds it and
switches it on:

```sh
npm add @cap2ui5/agent
```

```json
"cds": { "requires": { "cap2ui5": { "agent": true } } }
```

An app opts in where it is defined - `defineApp(name, cls, { agent: { ... } })`
- and the plugin keeps that option for the endpoint to read. Everything else
about the endpoint - its settings, the tools, the security model and the
audit log - is in that package's README.

## Configure

Under `cds.requires.cap2ui5` - in `package.json`, a `.cdsrc.json`, a profile or
`CDS_REQUIRES_CAP2UI5_*` environment variables, like any CAP setting:

```json
"cds": {
  "requires": {
    "cap2ui5": { "roles": ["admin"], "body_parser": { "limit": "20mb" } }
  }
}
```

| key | default | |
|---|---|---|
| `apps` | `srv/apps` | the directory scanned for app modules |
| `roles` | `["authenticated-user"]` | who may call: a role, or a list of roles any one of which lets the user in, as with CAP's `@requires`; `any` or `null` allows anonymous callers |
| `routes` | `/sap/bc/z2ui5`, `/rest/root/z2ui5` | where the roundtrip answers |
| `body_parser.limit` | CAP's `cds.server.body_parser.limit`, else `10mb` | the largest roundtrip body; a larger one gets 413 |
| `compression` | `true` | gzip for the page and the roundtrips, where the browser accepts it; `false` leaves compressing to a proxy in front |
| `timeout` | `60000` | the milliseconds an app's async `main( )` may take. Roundtrips run one at a time per process, so a `main( )` that waits holds everybody else's; past the limit its roundtrip is given up with a 504, its draft is not written and the next one runs. `0` or `false` is no limit. A roundtrip that came in behind others and took a second or more - its wait and its own `main( )` - is logged as a warning |
| `require_overlap` | `false` | refuse startup when the host lacks `outside()`. SQLite still serializes transactions |
| `max_in_flight` | `0` | total running and waiting roundtrips per process. A positive integer enables rejection with HTTP 503 and Retry-After 1 before entering a transaction |
| `max_values` | `50000` | how many values - objects, arrays and scalars - one roundtrip may carry; more is answered `413` before the framework parses it. Its parser blocks the process, and the time grows faster than the count: 50,000 took about five seconds, 300,000 in a 600 KB body 48. A model of a thousand rows of ten fields is 11,000. `0` or `false` is no limit |
| `agent` | off | the MCP endpoint for AI agents - `true` or `{ path, apps, confirm, forbidden, retention }`; needs the package `@cap2ui5/agent`, see [Agents](#agents-the-mcp-endpoint) |

`"cap2ui5": false` switches the plugin off: no route, and no `cap2ui5.Drafts`
table in the model. (`cap2ui5.AgentLog` is `@cap2ui5/agent`'s: it is in the
model while that package is installed.)

The route runs behind CAP's own middlewares and answers like a CAP service.
Whatever `cds.requires.auth` is configured to identifies the user. A caller who
is not logged in gets 401 with that strategy's login challenge. A user who
lacks the role gets 403.

0.1.0 read its settings from a top-level `cds.cap2ui5`. That key is no longer
read, and a project that still sets it fails to start, with a message naming
`cds.requires.cap2ui5`.

Everything the *framework* decides about a response — the
Content-Security-Policy, the security headers, the UI5 bootstrap URL, the
theme, the draft expiry, the CSRF gate — comes from the user exit,
`defineExit({ onPage, onRoundtrip })`, one per project.

## In production

The plugin admits work before opening a CAP transaction. It uses one slot
less than the configured database pool maximum, with a minimum of one slot
and eight slots when the maximum is unknown. A slot stays occupied through
commit or rollback. The limit applies across all tenants in the process.
Other CAP traffic can still exhaust the pool. Limit the total backlog with
`max_in_flight` according to measured traffic. The default allows unlimited
waiting. Neither limit interrupts a running framework call.


- **Who may call:** set `roles` to the roles your identity provider grants
  (XSUAA scopes, IAS groups). The default, `authenticated-user`, is CAP's own
  default for production.
- **Behind the approuter:** route the paths in `routes` to the CAP backend
  with the approuter's authentication, like the service paths. The approuter
  protects routes with an X-CSRF-Token by default (`csrfProtection`), and
  the routes work with it on: the frontend of `@abap2ui5/node-runtime`
  1.152.0, the runtime this version pins, answers the approuter's `403` with
  `x-csrf-token: Required` by fetching the token with a HEAD request and
  sending the roundtrip again with it
  ([abap2UI5#2802](https://github.com/abap2UI5/abap2UI5/pull/2802), in the
  runtime from 1.146.0 on). `test/project/test/approuter.e2e.mjs` runs that
  in a browser, through a real `@sap/approuter` with an `xsuaa` route and
  the protection on. Only a runtime older than 1.146.0 - an `overrides` to
  1.145.0 - sends no token and needs
  `"csrfProtection": false` on these routes. Beside the approuter's token
  the framework runs its own CSRF check: it compares `Origin`/`Referer` with
  the host, and the user exit configures it.
- **Scaling:** in the framework, roundtrips run **one at a time per
  process** - the transpiled framework keeps per-request state where ABAP
  keeps it per work process. A runtime with `outside( )` (after 1.152.0)
  lets a roundtrip give that turn away while it waits - for the database, an
  async `main( )`, an exit hook - so another user's roundtrip runs meanwhile.
  On SQLite they still take turns: a roundtrip is a transaction, and SQLite
  has one connection. With an older runtime an app whose `main( )` awaits a
  slow query holds every other user's roundtrip for as long. So: keep I/O in
  `main( )` short, scale with instances - the drafts are in the database, so
  any instance answers any roundtrip - and watch the log, which warns when a
  roundtrip that came in behind others took a second or more. An async
  `main( )` is given up after `timeout` (a minute) with a 504. After an
  `await` in `main( )`, `client.raw` calls go back into the framework in
  the roundtrip's own state; once the roundtrip is answered they are
  refused. The one thing that does not scale out is a *stateful* ABAP app
  (`set_session_stateful( )`): its session lives in the process, so it needs
  sticky routing and is lost in a restart.
- **Transactions:** a roundtrip is one transaction of the project's
  database - the draft and whatever the app wrote through `cds.ql` commit
  together after `main( )`, before the browser is answered. A roundtrip that
  fails rolls back, the app's rows included. A write that must stay even if
  the roundtrip fails - an audit record, say - goes into a transaction of its
  own: `await cds.tx(tx => tx.run(INSERT...))` commits on its own.
- **Body size:** a roundtrip carries the app's whole model.
  `cds.server.body_parser.limit`, CAP's global limit, applies here too;
  `body_parser.limit` above overrides it for this route.
- **Compression:** the route gzips what it answers where the browser accepts
  gzip - the page and every roundtrip of 1 kB or more - as the framework asks
  the ICF to on an ABAP system. Behind an approuter or an ingress that
  compresses too, nothing is compressed twice: it finds `Content-Encoding`
  set and passes the body on. `"compression": false` leaves the work to it
  and saves the CPU here.
- **Logs:** the plugin logs through `cds.log('cap2ui5')`, so production gets
  JSON records with the request's correlation id. Set the level with
  `cds.log.levels.cap2ui5`.
- **Database:** `cap2ui5.Drafts` is part of the model, so `cds deploy` and
  `cds build --production` create it like any other table (`.hdbtable` for
  SAP HANA) - and so is `cap2ui5.AgentLog` where `@cap2ui5/agent` is
  installed, whether the endpoint is switched on or not (ADR-009 has the
  reasons); its rows are deleted after `agent.retention` days (90). A draft is deleted after the
  user exit's `draft_exp_time_in_hours`, 4 hours unless the exit changes it.
  The framework deletes the expired drafts when somebody opens an app, and
  only then; `await purgeDrafts()` from `@cap2ui5/cds-plugin` runs the same
  `DELETE` from a scheduled job of the project's own and answers how many
  rows went (`{ hours }` for another expiry; per tenant inside
  `cds.tx({ tenant }, ...)`).
- **Multitenancy (MTX):** the draft store reads and writes through
  `cds.run`, which follows `cds.context`, so a tenant's drafts are in the
  tenant's database, and a draft id from another tenant finds nothing. The
  session a roundtrip runs in is the tenant's and the user's.
  `cap2ui5.Drafts` is part of the model, so a subscription deploys it into
  the new tenant's database. `test/project/test/mtx.test.mjs` subscribes two
  tenants of a project with `@sap/cds-mtxs` (SQLite, a database per tenant)
  and checks this. HANA's HDI containers per tenant are not tested.

## Performance

The browser sends changed paths, including cell deltas for tables. The
framework can omit an unchanged model. When it sends a model it returns
the complete bound data. Page large queries and only bind the current page. So what a roundtrip costs grows
with the model - one editable table of n rows, measured with
`npm run bench -- --rows <n>` in this repository (Node 22, a shared 4-core
machine; take the ratios, not the seconds):

| rows | answer, plain / gzip | start / edit one cell, 1.145.0 | 1.146.0 and later |
|---:|---|---|---|
| 500 | 45 / 6 kB | 2.7 s / 4.3 s | 0.9 s / 1.4 s |
| 1000 | 90 / 11 kB | 6.0 s / 12.1 s | 0.6 s / 1.4 s |
| 2000 | 181 / 21 kB | 19.6 s / 43.5 s | 1.6 s / 2.9 s |
| 8000 | 727 / 82 kB | - | 3.3 s / 16.4 s |

- **One roundtrip at a time per process.** The transpiled framework keeps
  per-request state in statics, so the plugin queues the roundtrips of a
  process. A small app's roundtrip (`npm run bench`, `ZCL_JS_HELLO`) takes
  about 14 ms on that machine - some 60 to 70 roundtrips a second per
  process, whoever they come from - and an async `main( )` that waits holds
  the queue for as long as it waits (`timeout`, [Configure](#configure)).
  Beyond that, run more instances: the drafts are in the project's database,
  so any instance answers any roundtrip.
- **Linear since 1.146.0.** On 1.145.0 the time grows with n², not
  in abap2UI5's ABAP but in two places of `@abaplint/runtime`: a LOOP ...
  WHERE over a sorted primary key reads every row, and CP rescans the rest
  of the draft's XML for every token the parser reads.
  `@abap2ui5/node-runtime` worked around both from 1.146.0 on - the right
  column, measured then - and `@abaplint/runtime` 2.13.96 fixed them at the
  source, so the runtime this version pins is linear with nothing to switch
  on (the package's README, "Large tables").
- **Node 24 is recommended.** CAP keeps `cds.context` in an
  `AsyncLocalStorage`, and on Node 22 that costs the transpiled framework -
  which awaits at nearly every method call - about as much time again as its
  own work. Node 24 keeps it in the async context frame, which costs next to
  nothing. On Node 22.7 and later,
  `NODE_OPTIONS=--experimental-async-context-frame` does the same: measured
  back to back, it halved the times in the table, on the quadratic runtime and
  on the linear one (2000 rows, an edit on the latter: 3.4 s, then 2.0 s).
- **`NODE_COMPILE_CACHE`.** The runtime is about 800 transpiled modules, and
  importing them takes 0.7 s on every start. With `NODE_COMPILE_CACHE` set
  to a directory, Node keeps their compiled code there and the import takes
  0.5 s - worth it for `cds watch`, which restarts on every save.
- **Compression.** The UI5 frontend is a bundle of about 190 kB the page
  loads from the route - 50 kB gzipped - and the route gzips it and every roundtrip of 1 kB or more where
  the browser accepts gzip (see [In production](#in-production)).

## Documentation

**[cap2ui5.github.io/docs](https://cap2ui5.github.io/docs/)** — the guide, the
API reference, the examples and the architecture, including why the exit is
registered rather than discovered and where UI5 itself comes from.

## Support

Bugs and questions: [github.com/cap2UI5/cap2UI5/issues](https://github.com/cap2UI5/cap2UI5/issues).
What changed between versions: [CHANGELOG.md](CHANGELOG.md).

## License

MIT
