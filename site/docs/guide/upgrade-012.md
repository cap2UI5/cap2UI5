# Upgrade to 0.12

::: warning 0.12.0 is not released yet
This page is written ahead of the release. The newest version on npm is
0.11.0; 0.12.0 is released on the first `@abap2ui5/node-runtime` that carries
the host contract it needs — see [Versions](./versions#unreleased). Nothing
below can be installed before that.
:::

0.12 removes more than it adds. There is **one way to write an app**
(`defineApp`), **one command** (`cap2ui5 abap2js`) and **one version** for the
four packages. A project that uses only `defineApp` and the translator changes
its version numbers and nothing else.

## Install

All packages you have, in one command, so that npm never sees a plugin beside
a package that names another one as its peer:

```sh
npm add @cap2ui5/cds-plugin@0.12.0
npm add @cap2ui5/cds-plugin@0.12.0 @cap2ui5/agent@0.12.0   # with the agent endpoint
npm add -D @cap2ui5/abap2js@0.12.0 @cap2ui5/samples@0.12.0 # with the translator, the samples
npm ls @cap2ui5/cds-plugin @abap2ui5/node-runtime
```

`npm ls` must show one plugin and one runtime. `@cap2ui5/samples` jumps from
0.5.3 to 0.12.0: it has the plugin's version from now on, and its peer range
is `^0.12.0` instead of a list of minors.

Commit your manifest and lockfile before upgrading, and keep the last working
deployment artifact. Afterwards run the application's tests, start an app,
submit an event, and continue a draft that existed before as its own user.

## `defineScreen` becomes `defineApp`

`defineScreen`, which 0.9.0 to 0.11.0 had beside `defineApp`, and the
`control( )` helper of 0.10.0 and 0.11.0 are gone. An app is one class given to `defineApp`, with one
`main(client)` — the shape an abap2UI5 app has, and the one abap2UI5's
documentation, samples and tooling describe.

| `defineScreen(name, { … })` | in a `defineApp` class |
|---|---|
| `state: () => ({ a: 1, rows: t.table({ … }) })` | the class's fields: `a = 1; rows = t.table({ … });` |
| `locals: () => ({ catalog })` | nothing to declare: a local variable in `main( )`, or a module constant. Not a field — a field is state, and is written to the draft |
| `view: ({ client }) => xml` | `if (client.check_on_navigated()) client.view_display(xml);` |
| `events: { NAME(ctx) { … } }` | `else if (client.check_on_event("NAME")) { … }`, or a method the branch calls |
| `ctx.state.a` | `this.a` |
| `agent: { … }` | `defineApp`'s third argument: `{ agent: { … } }` |
| `control(parent, "Button", { text })` | `parent.ele("Button").a({ n: "text", v: text })` on the [view builder](./views#the-view-builder), or the XML written out |

Before:

```js
defineScreen("BOOKS", {
  state: () => ({ index: 0, title: "Jane Eyre" }),
  view: ({ client }) => `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
    <Page title="Books">
      <Title text="${client._bind("title")}"/>
      <Button text="Next book" press="${client._event("NEXT")}"/>
    </Page>
  </mvc:View>`,
  events: {
    NEXT({ state }) {
      state.index = (state.index + 1) % 3;
      state.title = ["Jane Eyre", "The Raven", "Emma"][state.index];
    }
  }
});
```

After:

```js
import { defineApp } from "@cap2ui5/cds-plugin";

defineApp("BOOKS", class {
  index = 0;
  title = "Jane Eyre";

  main(client) {
    if (client.check_on_navigated()) {
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m">
        <Page title="Books">
          <Title text="${client._bind("title")}"/>
          <Button text="Next book" press="${client._event("NEXT")}"/>
        </Page>
      </mvc:View>`);
    } else if (client.check_on_event("NEXT")) {
      this.index = (this.index + 1) % 3;
      this.title = ["Jane Eyre", "The Raven", "Emma"][this.index];
    }
  }
});
```

Render in the `check_on_navigated()` branch, not in `check_on_init()` — see
[App Lifecycle](./lifecycle). The larger example of the same rewrite is
[`examples/bookshop/srv/apps/books.js`](https://github.com/cap2UI5/cap2UI5/blob/main/examples/bookshop/srv/apps/books.js),
which was a `defineScreen` in 0.11.0: a paged search with four events and a
service call.

What `defineScreen` typed — field names in a binding, the client's
signatures — `defineApp` types as well: annotate `main`'s parameter as
`Client<YourClass>`, see [TypeScript](./typescript). Event names are plain
strings again; nothing checks `"NEXT"` in the view against the branch.

## The command line

`cap2ui5`, the command of `@cap2ui5/abap2js`, has one command again:
`npx --no-install cap2ui5 abap2js`. The commands 0.10.0 and 0.11.0 added are
gone, with the starters they wrote and the `create-cap2ui5` generator, which
was never published:

| gone | what does the job |
|---|---|
| `create-cap2ui5`, `cap2ui5 create` | `cds init <name> --nodejs`, then `npm add @cap2ui5/cds-plugin` — the [Quickstart](./getting-started) |
| `cap2ui5 add app …` | `cds add cap2ui5` writes a first app, `srv/apps/hello.js`, into a project that has none; after that an app is a file you add to `srv/apps/` |
| `cap2ui5 add sample …` | `npm add -D @cap2ui5/samples` brings every sample; the [gallery](site:samples/) has each as a ZIP of a CAP project |
| `cap2ui5 doctor` | the start itself: the plugin logs the runtime it loaded and refuses a setting it does not know, a runtime it cannot run on and an app module that does not load. `npm ls @cap2ui5/cds-plugin @abap2ui5/node-runtime` shows what is installed |
| `cap2ui5 check` | your own tools: `tsc --noEmit` for types, your linter for syntax |
| `cap2ui5 upgrade` | `npm add` with the new version, as above |

`abap2js` itself only gained: it translates bounded integer series, integer
sorting, optional indexed reads, a single boolean row update, string
predicates, splitting and additional loops, and still refuses the rest with
file, row and column.

## Settings and the runtime

- **The setting `require_overlap` is gone.** Remove it; a project
  that still sets it fails to start, and the message says so.
- **The plugin runs on one runtime contract.** It asks the runtime for its
  `HOST_API` at startup and refuses another version. If your `package.json`
  has an `overrides` entry that puts a different `@abap2ui5/node-runtime`
  under the plugin, remove it: a runtime from before the contract — 1.152.0
  and earlier — is refused.
- **A waiting roundtrip no longer holds the others.** While one user's
  `main( )` awaits a query, another user's roundtrip runs
  ([One roundtrip at a time](../reference/configuration#one-roundtrip-at-a-time)).
  An app keeps its state in its fields, so nothing changes for it. A module
  variable that two users' roundtrips write was shared before and is shared
  now, and with this they can interleave at every `await`: move such state
  into fields.

## The site and the gallery

Not an upgrade of your project, but you may have links to them. The gallery's
code lab and browser studio — the layout editor, the app builder, the agent
and integration demos — are removed: they ran apps on an imitation of the
framework's client, in the browser, and so showed something other than the
framework. The [gallery](site:samples/) now runs a sample's ABAP original in
abap2UI5's browser playground, with the JavaScript translation beside it, and
its [migration page](site:samples/migrate.html) is the real translator in the
browser. Links to `lab.html` and `studio.html` lead nowhere.

The samples, the integration examples and this documentation moved into the
[cap2UI5 repository](https://github.com/cap2UI5/cap2UI5) — see
[The Ecosystem](./ecosystem#the-repositories).

## Coming from 0.10 or earlier

Go through the notes for every minor in between:
[Configuration: the runtime](../reference/configuration#the-runtime) has them,
from 0.8 on. Two that are easy to miss:

- `queue_timeout` (0.11.0) is opt-in. Measure the slowest requests before
  setting it; a 503 with `Retry-After` means a roundtrip was not admitted.
  Do not replay a business event automatically after a transport failure.
- 0.9.0 made `client.get_app(id)` and `client.app_state_get_href()`
  asynchronous and removed `client.window_bind_tab( )` and
  `client._event_client( )`.

## Rolling back

Redeploy the saved artifact, or restore both manifests and run `npm ci`. The
plugin's tables, `cap2ui5.Drafts` and `cap2ui5.AgentLog`, do not change with
0.12, so no deployment of the database is needed either way. A draft is the
framework's serialised app; whether one written under one runtime release
restores under another has not been tested for this page — expect users to
start their apps again after an upgrade or a rollback.
