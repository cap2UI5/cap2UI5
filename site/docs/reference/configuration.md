# Configuration

Everything the plugin reads lives under `cds.requires.cap2ui5` and is a plain
CAP configuration value: `package.json#cds`, a `.cdsrc.json`, a
`CDS_REQUIRES_CAP2UI5_*` environment variable, a profile — whatever you
already use. That is where SAP's own plugins keep their settings.

## The defaults

These ship in the plugin's own `package.json` and apply until you override one:

```json
{
  "cds": {
    "requires": {
      "cap2ui5": {
        "apps": "srv/apps",
        "roles": ["authenticated-user"],
        "routes": ["/sap/bc/z2ui5", "/rest/root/z2ui5"]
      }
    }
  }
}
```

| key | what it does |
|---|---|
| `apps` | the directory scanned for app modules, relative to `cds.root`. Every `.js`/`.mjs`/`.cjs` in it is imported once the runtime is up. A project without the directory simply has no JavaScript apps of its own. Apps a dependency brings come on top — see [Apps from a package](../guide/project-structure#apps-from-a-package) |
| `roles` | who may call: a role, or a list of roles any one of which lets the user in, as with CAP's `@requires`. `any` or `null` lets anonymous callers in — read the box below first |
| `routes` | the paths the roundtrip answers on. Both defaults exist so that a frontend or a bookmark written for either name works. A GET on a route answers with the page, and the UI5 frontend that page runs comes from the same route — there is no separate static route to configure |
| `body_parser.limit` | the largest roundtrip body, a larger one gets 413. No default of its own: CAP's `cds.server.body_parser.limit` applies, else `10mb`. A roundtrip carries the app's whole model, so a table of a few thousand rows is an ordinary request |
| `compression` | `true`: the page, the frontend bundle and every roundtrip of 1 kB or more are gzipped where the browser accepts gzip — with 0.8.0 the bundle goes out as 57 kB instead of 194 kB (measured; up to 0.7.0 the frontend was part of the page). Nothing is compressed twice behind an approuter or ingress that compresses too; `false` leaves the work to it. From 0.8.0 on the gzip is the runtime package's own `compress( )`; for a project nothing changes |
| `timeout` | since 0.6.0. The milliseconds an app's async `main( )` may take: `60000` unless set, `0` or `false` for no limit. See [One roundtrip at a time](#one-roundtrip-at-a-time) |
| `max_values` | since 0.9.0. How many values — objects, arrays and scalars — one roundtrip may carry: `50000` unless set, `0` or `false` for no limit. More is answered `413` before the framework parses it; its parser blocks the process, and its time grows faster than the count |
| `max_in_flight` | since 0.9.0. The most roundtrips, running and waiting, this process takes. `0`, the default, is no limit. One more is answered HTTP 503 with `Retry-After: 1` |
| `queue_timeout` | since 0.11.0. The milliseconds a roundtrip may wait to be admitted, before a database transaction is opened for it. `0`, the default, is no deadline. A roundtrip that waited longer is answered HTTP 503 with `Retry-After: 1` |
| `agent` | Needs the package `@cap2ui5/agent` (its own since 0.9.0). Off unless set: `true`, or `{ path, apps, confirm, forbidden, retention }`, switches on the MCP endpoint AI agents operate apps through — see [Agents](../guide/agents) |

The first three have their defaults in the plugin's `package.json`; the rest
are read by `plugin/lib/config.js`, which holds theirs. A `timeout` that is
not a number of milliseconds, an `agent` setting the endpoint does not know and
an empty `routes` list fail the start, naming the setting — and so does, since
0.9.0, a key the plugin does not know: a misspelt `timout` would otherwise do
nothing.

`"cap2ui5": false` under `cds.requires` switches the plugin off: no route, and
no `cap2ui5.Drafts` table in the model. The agent package contributes its own [audit model](./database#agentlog).

::: info `accelerate` is gone with 0.8.0
Up to 0.7.0 there was one more key, `accelerate`, which switched the runtime's
`accelerate( )` off. Plugin 0.8.0 removes it: the runtime it hosts is linear
on large tables by itself (see [Performance](#performance)), so there is
nothing left to switch. Since 0.9.0 a project that still sets the key fails to
start, as with any key the plugin does not know: remove it.
:::

::: info `require_overlap` is gone with 0.12.0
0.9.0 to 0.11.0 had `require_overlap`, which refused a runtime that could not
give the framework to the next roundtrip while one waits. Every runtime 0.12.0
runs on can — it is part of the runtime's host contract — so the setting fails
the start with a message that says to remove it. 0.12.0 is **not released
yet**.
:::

::: info Coming from 0.1.0
0.1.0 read a top-level `cds.cap2ui5`, with `requires` for the roles. Since
0.9.0 it is no longer read, and a project that still sets it fails to start,
with a message naming the new place: move the settings under
`cds.requires.cap2ui5`, and rename `requires` to `roles`. (0.2.0 to 0.8.0 read
it with a warning. Ignoring it silently would have let `requires` fall back to
the default role — an upgrade that widened who may call.)
:::

## Overriding

In your project's `package.json`:

```json
{
  "cds": {
    "requires": {
      "cap2ui5": {
        "apps": "srv/ui",
        "routes": ["/ui5"],
        "body_parser": { "limit": "20mb" }
      }
    }
  }
}
```

or per profile, the usual CAP way:

```json
{ "cds": { "[production]": { "requires": { "cap2ui5": { "roles": ["MyUi5Role"] } } } } }
```

## Authentication — and what opening the route costs

The route runs **behind CAP's own middleware chain**, so whatever
`cds.requires.auth` is configured to has already identified the caller by the
time the plugin's guard decides. That is not a detail: `cds.context`, and with
it `cds.context.user`, only exists where CAP's middlewares ran.

The guard decides the way CAP decides for a service annotated with
`@requires`: a user with any one of `cap2ui5.roles` is let in. A caller who is
not logged in gets **401** with the auth strategy's login challenge; a
logged-in user without the role gets **403**. Both are answered by CAP's own
error middleware, in CAP's error format.

::: warning Setting `roles` to `any` or `null` opens more than the door
Then every caller who has not logged in is CAP's anonymous user — and the
draft store binds each session to `cds.context.user.id`. So *all* anonymous
visitors share one owner and therefore each other's sessions. That is the
documented consequence of turning authentication off, not a defect, but a
public demo and a shared staging system are very different things.
:::

Verified for **every** auth kind, not just the development ones — the chain is
read in a child process per kind in `cap-abi.test.mjs`:

```
mocked  ["cds_context","OBJ:[]","basic_auth","OBJ:[]"]
basic   ["cds_context","OBJ:[]","basic_auth","OBJ:[]"]
dummy   ["cds_context","OBJ:[]","dummy_auth","OBJ:[]"]
jwt     ["cds_context","OBJ:[]","jwt_auth","OBJ:[]"]
xsuaa   ["cds_context","OBJ:[]","jwt_auth","OBJ:[]"]
ias     ["cds_context","OBJ:[]","ias_auth","OBJ:[]"]
```

The auth middleware is a plain function in all six, so the route really does
run behind it under `xsuaa` and `ias` and not only under `mocked`.

## The runtime

`@cap2ui5/cds-plugin` depends on `@abap2ui5/node-runtime` **pinned exactly**,
so `npm add @cap2ui5/cds-plugin` already gives you one known runtime release.
There is nothing to add to your own `package.json`.

| cap2UI5 | runtime it pins | what came with that runtime |
|---|---|---|
| 0.4.0 | `1.146.0` | the frontend's `X-CSRF-Token` handshake with the approuter, `accelerate( )`, `view_display`'s transitions |
| 0.5.0 | `1.147.0` | flat tables written to JSON directly, the draft kept as a digest, the developer tools as a bundle of their own |
| 0.6.0, 0.7.0 | `1.149.0` | the windowed table in its first, framework-driven form. The eight obsolete invisible custom controls (`z2ui5.cc.Timer`, `Focus`, `Scrolling`, `Title`, `LPTitle`, `Favicon`, `History`, `Info`) are gone from the frontend: a view that still names one fails to load |
| 0.8.0 | `1.151.0` | protocol 3 and app-driven windowing |
| 0.9.0, 0.10.0, 0.11.0 | `1.152.0` | no `_event_client( )`, the information message box as the default, `410` for a draft that is gone, binding of SORTED and HASHED tables |
| 0.12.0, **not released yet** | the first release with `HOST_API` 1 | the runtime's versioned host contract: the plugin boots through `initialize( )` and `run( )` and nothing else, and a roundtrip that waits gives the framework to the next one |

The [Versions](../guide/versions#published-releases) page has the dates, and
the plugin's [CHANGELOG](https://github.com/cap2UI5/cap2UI5/blob/main/plugin/CHANGELOG.md)
the full list per release. No release pinned the runtime releases in between.

### Upgrading from 0.11 to 0.12.0 {#upgrade-012}

0.12.0 is **not released yet**. It removes `defineScreen`, `control( )`, the
`require_overlap` setting and the commands `create`, `add`, `doctor`, `check`
and `upgrade`, and brings all four packages to one version. What to write
instead is on a page of its own: [Upgrade to 0.12](../guide/upgrade-012).

### Upgrading from 0.10 to 0.11.0 {#upgrade-011}

Update the plugin, agent and translator together to 0.11.0 if installed, and
the samples to 0.5.3. The runtime stays the one 0.10.0 pins. Existing
projects keep their admission behavior.
To expire requests before a database transaction starts, set
`cds.requires.cap2ui5.queue_timeout` in milliseconds. Zero disables the
deadline. Expired requests receive HTTP 503 with `Retry-After: 1`.

### Upgrading from 0.9 to 0.10.0 {#upgrade-010}

Update the plugin and the installed optional packages together. Samples
0.5.1 exclude plugin 0.10.0; use 0.5.2. The runtime stays the one 0.9.0
pins. To collect queue wait, active requests, roundtrip duration and draft
size, initialize your OpenTelemetry SDK before CAP loads the plugin.

### Upgrading from 0.8 to 0.9.0 {#upgrade-09}

0.9.0 moves from runtime `1.151.0` to `1.152.0`.

- Install `@cap2ui5/abap2js` for translation and `@cap2ui5/agent` for MCP.
  Move `purgeAgentLog` imports to the agent package and include it when
  deploying a model that needs the [audit table](./database#agentlog).
- Use `async main(client)` and await `client.get_app(id)` and
  `client.app_state_get_href()`. Calling `client.get_app()` without an ID
  stays synchronous.
- Replace `client._event_client(…)` with `client.follow_up_action({ val, view, t_arg })`.
  The default message box type is now `information`.
- `client.window_bind_tab(…)` is gone: abap2UI5 removed the windowed table,
  and the client follows the interface. [Page in the app](../api/client#paging).
- A top-level `cds.cap2ui5`, and a key under `cds.requires.cap2ui5` the plugin
  does not know, fail the start.
- Missing, expired and inaccessible drafts return HTTP 410. Restart the app to
  create a new draft.
- A roundtrip commits the draft and writes through the same CAP database
  transaction together. An exception or timeout rolls them back. External
  service calls can still have side effects.

### 0.8.0 and runtime `1.151.0`

Projects upgrading from 0.7.0 also need to account for the following changes.

- **The windowed table is the app's.**
  `client.window_bind_tab({ val, total, event, window })` binds a result the
  app loads a window at a time; the framework no longer sorts, filters or
  counts, `t_sort` and `t_filter` are no parameters any more and
  `client.window_get_row( )` is gone. (0.9.0 then removes the windowed table
  altogether — see [`client`](../api/client#paging).)
- **`client._bind_edit( )` and the `*_model_update( )` no-ops are gone**, as
  they left `z2ui5_if_client`. Write `_bind( )`; delete the update calls —
  left in, one fails with "is not a function".
- **`client.hash_set( )` and `client.hash_replace( )` write the URL only for
  an app that owns the hash** — a listener registered with
  `cs_event.hash_attach_changed`.
- **The wire is protocol 3** — nothing for an app, something for a test or a
  tool that reads the response. See [HTTP Protocol](./protocol).

What comes with it and breaks nothing: a change made in place to a table or a
structure field is kept ([Data Binding](../guide/data-binding#tables)); the
client's `check_on_nav_back( )`, `get_nav_tag( )`, `check_nav_pending( )`,
`get_start_param( )`, `timer_set( )` and `timer_stop( )`; a draft chain pruned
to two rows ([Persistence](../guide/persistence#retention)); and the page as a
small loader for a frontend bundle. The `accelerate` key is removed, see above.

The runtime resolves as the plugin's own dependency, at the pinned version.
The log names what was loaded at startup — the release, where it was found,
and from 0.12.0 on the version of the runtime's host contract:

```
[cap2ui5] - @abap2ui5/node-runtime <release> from …/node_modules/@abap2ui5/node-runtime
[cap2ui5] - drafts live in cap2ui5.Drafts (runtime host API 1)
```

An `overrides` entry in your `package.json` can put another runtime release
under the plugin. From 0.12.0 on the plugin asks the runtime for its
`HOST_API` at startup and refuses one that speaks another version, or none,
with a message naming both sides — up to 0.11.0 it asked function by function
what the runtime it found could do.

Backend, UI5 frontend and wire protocol version come from that one package,
which is what makes a frontend/backend mismatch impossible. See
[HTTP Protocol](./protocol).

## Performance

A roundtrip carries the app's model, restored from the draft, run and answered
whole, so its cost grows with the model. Measured by the plugin on one editable
table (the plugin's README has the table):

- **Linear since the runtime of plugin 0.4.0.** Before it, a table of n rows
  cost time in n² — not in abap2UI5's ABAP but in two places of
  `@abaplint/runtime` it runs on. The runtime worked around both with its
  `accelerate( )`: measured on the runtime of plugin 0.4.0, 2000 rows start in
  1.6 s instead of 19.6 s, and an edited cell answers in 2.9 s instead of
  43.5 s. `@abaplint/runtime` 2.13.96 fixed them at the source, so the runtime
  0.8.0 pins is linear with nothing to switch on — which is why the
  `accelerate` key went. That last step is the plugin's README's statement;
  the table was not measured again for this page.
- **Node 24 is recommended.** CAP keeps `cds.context` in an
  `AsyncLocalStorage`, which on Node 22 costs the transpiled framework about
  as much again as its own work; Node 24 keeps it nearly free. On Node 22.7
  and later, `NODE_OPTIONS=--experimental-async-context-frame` does the same.
- **`NODE_COMPILE_CACHE`** set to a directory saves part of the runtime's
  import on every start — worth it for `cds watch`.

## One roundtrip at a time

Since 0.5.0 roundtrips run **one at a time per process** in the framework —
from 0.8.0 on through the runtime package's own `exclusive( )`. The transpiled
framework keeps per-request state where ABAP keeps it per work process — and
the draft store really awaits the database, so without a queue a second
request could run inside the first and share that state. A failed roundtrip
never blocks the next one.

What a roundtrip does while it **waits** depends on the version:

- **From 0.12.0 on** (**not released yet**) a roundtrip gives the framework
  to the next one while it waits — for the draft store's queries, an async
  `main( )`, the exit hooks. The runtime's `outside( )` puts the request's
  state aside and brings it back. So a slow query in one user's `main( )` no
  longer holds everybody else's roundtrip. The framework's own work and a
  synchronous `main( )` still take turns. And on SQLite whole roundtrips still
  do: a roundtrip is one database transaction, and SQLite has one connection.
- **Up to 0.11.0**, on the runtime those versions pin, the turn is kept for
  the whole roundtrip: a slow query or a remote call that does not answer
  holds **every other user's** roundtrip for as long.

Either way: keep the I/O in `main( )` short, and scale with instances — see
[Deployment](./deployment#what-changes-in-production-and-what-does-not).

Since 0.6.0 two things make that visible and bounded — 0.5.0 has the queue
without them. Both are measured, with plugin 0.6.0 on localhost:

- **`timeout`.** An async `main( )` that takes longer than
  `cds.requires.cap2ui5.timeout` milliseconds — a minute unless set — has its
  roundtrip given up. The browser gets **504** with
  `roundtrip timed out (<id>)`, the draft of that roundtrip is not written,
  and the next roundtrip runs. `0` or `false` is no limit. A synchronous
  `main( )` cannot be interrupted and is not timed, and neither is a
  transpiled ABAP app. Measured: with the limit at 1500 ms, a `main( )` that
  waited 20 seconds was answered 504 after 1525 ms, the roundtrip of another
  user queued behind it got its 200 right after, and the same user carried on
  from the draft id they had. With the default, the 504 came after 60 seconds.
  A synchronous `main( )` that spun for 3 seconds was not cut off.
- **A warning.** Since 0.9.0 a roundtrip that arrived behind other requests
  and took a second or more logs its elapsed time and the number of earlier
  requests. The warning starts with `a roundtrip took … ms behind … other(s)`.

::: warning Upgrading from 0.5.0
An app whose async `main( )` legitimately takes longer than a minute fails
with 504 from 0.6.0 on. Raise the setting, or set it to `0`, for that project.
:::

## What the plugin does not configure

Everything the **framework** decides about a response — the UI5 bootstrap URL,
the Content-Security-Policy, the security headers, the theme, the draft expiry
and the CSRF gate — is not a `cds.requires.cap2ui5` option. It comes from the user
exit, registered with `defineExit`:

```js
// srv/apps/exit.js
import { defineExit } from "@cap2ui5/cds-plugin";

defineExit({
  onPage(cfg, ctx) { cfg.theme = "sap_horizon_dark"; },
  onRoundtrip(cfg) { cfg.draft_exp_time_in_hours = 24; },
});
```

One per project, and the whole surface is on [The User Exit](../guide/user-exit).

## Errors

An unhandled error in the roundtrip answers `500` with
`roundtrip failed (<id>)`, where `<id>` is `cds.context.id` — stripped, since
0.5.0, to letters, digits and `. _ : -`, because CAP takes that id from a
request header when there is one. A `main( )` that ran out of
[time](#one-roundtrip-at-a-time) answers `504` with
`roundtrip timed out (<id>)` instead (since 0.6.0). The detail — the stack, the SQL, the entity names —
goes to the server log under the same id. That is deliberate: CDS and driver
messages carry entity names, SQL fragments and deployment paths, and none of it
belongs in an HTTP response.

## Next

- [**Deployment**](./deployment) — what changes when this leaves your laptop
- [**Database Model**](./database) — `cap2ui5.Drafts` and `cap2ui5.AgentLog`
- [**Agents: the MCP Endpoint**](../guide/agents) — what `agent` switches on
- [**The User Exit**](../guide/user-exit) — the CSP, the headers, the draft expiry
- [**Architecture**](./architecture) — how the pieces fit
