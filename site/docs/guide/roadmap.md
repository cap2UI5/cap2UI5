# Roadmap

What is planned is in one place, the repository's
[ROADMAP.md](https://github.com/cap2UI5/cap2UI5/blob/main/ROADMAP.md) — this
page does not repeat it. What it has is the other half: what is limited
**today**, and what is deliberately not planned.

::: tip How to read this
**Known limits today** is true of the version this site describes — see
[Versions](./versions). If a limit matters to your project, check the
[issues](https://github.com/cap2UI5/cap2UI5/issues) before you build around
it. What changed from release to release is on [Versions](./versions) and in
the plugin's
[CHANGELOG](https://github.com/cap2UI5/cap2UI5/blob/main/plugin/CHANGELOG.md);
how cap2UI5 became a host for abap2UI5's runtime instead of a port of it is in
[Where cap2UI5 Comes From](./where-it-comes-from).
:::

## Known limits today

### Not yet run on BTP

Behind an approuter, the route `cds add approuter` generates works as it is
since 0.4.0: the frontend in its runtime, and in every later one, does the
`X-CSRF-Token` handshake the approuter asks for. The plugin's suite runs that
in a browser through a real `@sap/approuter`, against a stand-in for XSUAA —
not against a real XSUAA or IAS instance, and not on BTP; see
[Deployment](../reference/deployment#the-approuter-and-its-csrf-token). The
same goes for the [agent endpoint](./agents): tested in the plugin's suite,
not run on BTP. Multitenancy is tested with `@sap/cds-mtxs` on SQLite, a
database per tenant; HANA's HDI containers are not.

### One roundtrip at a time in the framework

Since 0.5.0 one roundtrip per process is in the framework at a time. A
roundtrip costs milliseconds, so it is rarely felt. From 0.12.0 on (**not
released yet**) a roundtrip that waits — for the database, an async
`main( )` — gives the framework to the next one; up to 0.11.0 an app whose
`main( )` awaits something slow holds everybody on that instance until
`timeout` gives that roundtrip up, a minute unless set. A synchronous
`main( )` is not bounded at all, and holds the process in every version. On
SQLite whole roundtrips take turns. A stateful ABAP app keeps its session in
the process and needs sticky routing. See
[Configuration](../reference/configuration#one-roundtrip-at-a-time) and
[Deployment](../reference/deployment#scaling).

### The apps are JavaScript, and so are the errors

A mistyped field name throws at runtime, not at edit time:
`client._bind("nmae")` names the app's known fields, and an untypeable field
is named in a warning. The package ships TypeScript declarations, so an
annotated client —
`/** @param {import("@cap2ui5/cds-plugin").Client<{ name: string }>} client */`
— gets completion and checked field names in the editor; nothing checks an
unannotated app. See [TypeScript](./typescript).

### `abap2js` translates part of ABAP

The [translator](./migration-from-abap2ui5) in `@cap2ui5/abap2js` knows the ABAP an abap2UI5 app is written
in and refuses the rest — a field-symbol, `SELECT`, a `sy-` field — with file,
row and column. What it refuses you translate by hand. Of abap2UI5's 145
samples at 1.151.0, 76 are in `@cap2ui5/samples` — 71 translated by
`abap2js`, five ported by hand. The [gallery](site:samples/) has the coverage
per class on its migration page.

### UI5 comes from the CDN, and only from the CDN

The route serves the abap2UI5 frontend, not UI5 itself: the page bootstraps from
`sdk.openui5.org`, and there is no local `/resources` route to fall back to. A
server without outbound internet access renders nothing until you host a UI5
distribution yourself and point `cfg.src` at it in a
[user exit](./user-exit#onpage). Shipping a local copy in the plugin is open.

The browser test follows the same road: it renders against the CDN, and where
there is none it answers the CDN's requests from a local `openui5-dist` — so a
control introduced after that fallback's release is covered by a CDN run and
not by a sandboxed one.

### Nothing runs an app in the browser alone

A cap2UI5 app is server code: it needs a CAP server. The published
[gallery](site:samples/) therefore runs a sample's **ABAP original** in
abap2UI5's browser playground — the framework itself, transpiled, in the
page — and shows the JavaScript translation beside it; the JavaScript app
runs in a CAP project (`npm run gallery` in the repository's `samples/`, or
the ZIP the gallery offers for every sample). Until 0.12 the gallery also had
a code lab and a studio that ran apps on an imitation of the framework's
client. They are removed: what they showed was not the framework.

## What is deliberately not planned

**A view builder of cap2UI5's own.** The builder a JavaScript app uses is
abap2UI5's `z2ui5_cl_ui5_view_builder`, rendered by the transpiled class in
the runtime — see [The view builder](./views#the-view-builder). A UI5 XML
string in a template literal works as well.

**A second way to write an app.** An app is one class given to `defineApp`,
with one `main(client)`, as an abap2UI5 app is one class with one `main`.
0.9.0 to 0.11.0 had `defineScreen` beside it; 0.12.0 removes it, because two
ways meant two things to document, type, test and keep in step with upstream.

**A second implementation of anything upstream owns.** The whole point of the
current design is that there is one implementation of the framework. A feature
that belongs in abap2UI5 belongs upstream, where it also reaches every ABAP
user — the four seams and a bug fix went that way already.

## Next

- [**Where cap2UI5 Comes From**](./where-it-comes-from) — the change of strategy
- [**Architecture**](../reference/architecture) — what the plugin is and is not
