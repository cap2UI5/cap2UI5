# The Ecosystem

cap2UI5 is a small project sitting on a larger one. Knowing which repository
owns what saves time when something breaks.

## The repositories

Two, and one for the organisation's profile:

| | |
|---|---|
| [**abap2UI5/abap2UI5**](https://github.com/abap2UI5/abap2UI5) | the framework itself: the ABAP sources and the UI5 shell. Everything cap2UI5 runs comes from here |
| [**cap2UI5/cap2UI5**](https://github.com/cap2UI5/cap2UI5) | everything cap2UI5 is — the packages, the examples, this documentation and the landing page, see below |
| [**cap2UI5/.github**](https://github.com/cap2UI5/.github) | the organisation's profile and community files |

What is where in cap2UI5/cap2UI5:

| | |
|---|---|
| `plugin/` | the npm package `@cap2ui5/cds-plugin` |
| `abap2js/` | the npm package `@cap2ui5/abap2js`: the translator and the `cap2ui5` command |
| `agent/` | the npm package `@cap2ui5/agent`: the MCP endpoint and its audit log |
| `samples/` | the npm package `@cap2ui5/samples` — abap2UI5's samples as cap2UI5 apps, 71 translated with `@cap2ui5/abap2js` and five ported by hand — and the [gallery](site:samples/) |
| `examples/bookshop/` | a CAP project using the plugin: the example to read |
| `examples/stack/` | a CAP project that reaches other systems — OData, RFC, a workflow — with an MTA to rehearse a deployment |
| `site/` | this documentation |
| `home/` | the [landing page](site:) |
| `docs/adr/` | the decisions that led to the current design — [ADR-008](https://github.com/cap2UI5/cap2UI5/blob/main/docs/adr/adr-008-host-not-port.md) is the one that made cap2UI5 a host rather than a port |
| `runtime/` | a stand-in for `@abap2ui5/node-runtime` that the repository's own tests fill from upstream |

The samples, the integration examples, the documentation and the landing
page were repositories of their own until 0.12 — `cap2UI5/samples`,
`cap2UI5/samples-stack`, `cap2UI5/docs` and `cap2UI5/cap2UI5.github.io`. They
moved here with their history, so that a page, a sample and the package they
describe are one commit, and the site is built from it: the landing page, the
documentation under `docs/` and the gallery under `samples/`.

The four repositories of the earlier port — `builder-abap2UI5-js`, which
transpiled abap2UI5 into JavaScript, and `builder-cap2UI5`,
`builder-cap2UI5-web` and `web-cap2UI5-build`, which generated an application
and a playground from it — are archived or being archived. Nothing consumes
their output: `@cap2ui5/cds-plugin` depends on `@abap2ui5/node-runtime` from npm, which
abap2UI5 builds itself.

## The packages

| | |
|---|---|
| `@cap2ui5/cds-plugin` | Registers apps, mounts the CAP route and stores drafts |
| `@cap2ui5/abap2js` | Optional [ABAP translator](./migration-from-abap2ui5) |
| `@cap2ui5/agent` | Optional [MCP tools and audit log](./agents) |
| `@abap2ui5/node-runtime` | abap2UI5: upstream's ABAP, downported and transpiled over open-abap, with the UI5 frontend, which the page its GET answers with loads from the same route — backend and frontend from one commit. Since 0.8.0 it also brings what a Node host needs: the plugin boots it, queues the roundtrips, keeps stateful sessions and gzips through the package's own entry point |
| `@cap2ui5/samples` | abap2UI5's samples as cap2UI5 apps. Optional: added to a project, they run beside its own apps — see [Apps from a package](./project-structure#apps-from-a-package) |

The four `@cap2ui5` packages have one version and are released together, each
release on one runtime release, which the plugin pins exactly — see
[Versions](./versions).

Up to 0.2.0 the plugin was the unscoped
package `cap2ui5`. On npm that name is now only a deprecated placeholder that
installs nothing usable; its `cap2ui5` command prints where to go instead.

## What the plugin does and does not own

**Owns:** the CAP route and its authentication guard, `cap2ui5.Drafts` and the
draft store over it, `defineApp` and the client that maps a JavaScript app
onto `z2ui5_if_client` and the two ABI gates. The separate agent package
provides the endpoint policy and `cap2ui5.AgentLog`. The queue that runs
roundtrips one at a time and the per-user session layer for stateful ABAP
apps were the plugin's in 0.5.0 to 0.7.0; from 0.8.0 on they are the runtime
package's own (`exclusive( )`, `withSession( )`), which the plugin calls, and
so is the gzip (`compress( )`).

**Does not own:** views, the wire format, the model service, the lifecycle, the
UI5 shell, the frontend actions — all upstream's, running unmodified. The plugin
deliberately contains no framework logic, which is what makes drift impossible.

## Where to report it {#where-to-report}

Decide by **which layer produced the symptom**:

| symptom | where |
|---|---|
| the route 401s, the draft is not found, an app is not registered, a `client.…` method answers differently than in ABAP | [cap2UI5/cap2UI5](https://github.com/cap2UI5/cap2UI5/issues) |
| a control renders wrong, an event does not fire, the frontend throws, a framework method misbehaves | [abap2UI5/abap2UI5](https://github.com/abap2UI5/abap2UI5/issues) — it is the same bug an ABAP user would see |
| a page here is wrong or out of date, a sample or the gallery misbehaves | [cap2UI5/cap2UI5](https://github.com/cap2UI5/cap2UI5/issues) as well — `site/` and `samples/` are part of it |

Unsure? Open it on cap2UI5 and say what you saw. Moving it costs a comment.

::: tip This routing is not bureaucracy
A framework bug fixed upstream reaches every ABAP user too, and comes back here
on the next runtime bump. The codepage bug this project found was exactly that:
discovered on a transpiled Node runtime, fixed at the source, and now fixed for
everyone.
:::

## abap2UI5's own ecosystem

The [samples](https://github.com/abap2UI5/samples),
[samples-controls](https://github.com/abap2UI5/samples-controls) and the
documentation at [abap2ui5.org](https://www.abap2ui5.org) are ABAP, but the
framework calls are the same ones. The
[translation table](./migration-from-abap2ui5#the-translation-table) maps them
onto the JavaScript facade, so a sample there is still a worked example here.

## Next

- [**Where cap2UI5 Comes From**](./where-it-comes-from) — why it is a host and not a port
- [**Architecture**](../reference/architecture) — the layers in one picture
