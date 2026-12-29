# Versions

cap2UI5 has **one version**. The four packages — `@cap2ui5/cds-plugin`,
`@cap2ui5/abap2js`, `@cap2ui5/agent` and `@cap2ui5/samples` — are released
together from one repository, under one number and one tag `v<version>`, and
each names the plugin of the same version as its peer. So there is nothing to
match: install the packages you need at the same version.

| Package | Install in a CAP project | Purpose |
| --- | --- | --- |
| Plugin | `npm add @cap2ui5/cds-plugin` | Run apps and persist drafts |
| [Samples](./getting-started#the-samples) | `npm add -D @cap2ui5/samples` | Run 76 of abap2UI5's samples beside your own apps |
| [Translator](./migration-from-abap2ui5#translate-it-cap2ui5-abap2js) | `npm add -D @cap2ui5/abap2js` | Translate ABAP app classes into JavaScript |
| [Agent](./agents#switch-it-on) | `npm add @cap2ui5/agent` | Enable MCP tools and audit logging |

Only the plugin is required. `npm ls @cap2ui5/cds-plugin @abap2ui5/node-runtime`
shows what a project resolved: one plugin, and the one runtime release it
pins.

## A release follows the runtime

What cap2UI5 adds to a CAP project is abap2UI5's runtime, hosted. The plugin
depends on `@abap2ui5/node-runtime` **pinned exactly**, so "which abap2UI5 is
this" has one answer per cap2UI5 version: cap2UI5 X pins runtime Y. A cap2UI5
release follows a release of the runtime — one cap2UI5 release per runtime
release, all four packages together. The release pull request sets the pin and
the version everywhere (`node scripts/release.mjs follow-runtime` in the
repository, run by the workflow `follow-runtime.yml`), and
`node scripts/release.mjs check` is the gate that holds every package to one
version and the runtime to an exact pin.

While the version starts with 0, a minor release may break the API. What
changed is in each package's changelog —
[plugin](https://github.com/cap2UI5/cap2UI5/blob/main/plugin/CHANGELOG.md),
[translator](https://github.com/cap2UI5/cap2UI5/blob/main/abap2js/CHANGELOG.md),
[agent](https://github.com/cap2UI5/cap2UI5/blob/main/agent/CHANGELOG.md),
[samples](https://github.com/cap2UI5/cap2UI5/blob/main/samples/CHANGELOG.md).

## 0.12.0 — not released yet {#unreleased}

This site describes **0.12.0, which is not released yet**. The newest release
on npm is 0.11.0, and that is what the install commands above bring until
0.12.0 is tagged.

0.12.0 needs a runtime that exports `HOST_API` 1, the runtime's versioned
contract for a host — `initialize({ draftStore, serializer })`, `run( )`,
`exclusive( )`, `outside( )`, `withSession( )` and the functions that register
a class. The first runtime release that has it is the one after abap2UI5
1.153.0. Its number is not known yet; 0.12.0 is released on it, and the
release pull request sets the pin.

What differs until then, for a reader of these pages with 0.11.0 installed:

- 0.11.0 still has `defineScreen`, `control( )` and the commands `create`,
  `add`, `doctor`, `check` and `upgrade`. 0.12.0 removes them; these pages
  teach only `defineApp` and `cap2ui5 abap2js`, which 0.11.0 has as well.
  [Upgrade to 0.12](./upgrade-012) has what to write instead.
- 0.11.0's samples are `@cap2ui5/samples` 0.5.3, versioned on their own, with
  a peer range that lists the plugin's minors from 0.8 to 0.11.
- On 0.11.0 a roundtrip that waits holds every other roundtrip of the process;
  from 0.12.0 on it gives the framework to the next one — see
  [One roundtrip at a time](../reference/configuration#one-roundtrip-at-a-time).

## What a version needs

| Component | Supported or tested | What to check |
| --- | --- | --- |
| Node.js | 22 or later; 22 and 24 in CI | Node 24 is [recommended](../reference/configuration#performance). |
| CAP | `@sap/cds` 9 or later; 9 with `@cap-js/sqlite` 2 and 10 with `@cap-js/sqlite` 3 in CI | |
| UI5 | OpenUI5 from the runtime's bootstrap URL | CDN access from the browser, and the controls your app uses in the UI5 release it loads. |
| Database | SQLite and PostgreSQL in CI | HANA is not run in CI — see [Deployment](../reference/deployment). |

## Published releases

Taken from the plugin's changelog and the release tags. Up to 0.11.0 the
translator and the agent (packages of their own since 0.9.0) carried the
plugin's number, and the samples their own.

| cap2UI5 | Released | Runtime it pins | In one line |
| --- | --- | --- | --- |
| 0.12.0 | **not released yet** | the first release with `HOST_API` 1 | one way to write an app, one command, one version for all four packages |
| 0.11.0 | 2026-12-22 | 1.152.0 | `queue_timeout` |
| 0.10.0 | 2026-12-21 | 1.152.0 | OpenTelemetry metrics |
| 0.9.0 | 2026-12-21 | 1.152.0 | translator and agent as packages of their own, a roundtrip as one database transaction |
| 0.8.0 | 2026-11-27 | 1.151.0 | wire protocol 3 |
| 0.7.0 | 2026-11-19 | 1.149.0 | `t.ref( )` |
| 0.6.0 | 2026-11-16 | 1.149.0 | `timeout`, `purgeDrafts` |
| 0.5.0 | 2026-10-14 | 1.147.0 | the agent endpoint, roundtrips one at a time |
| 0.4.0 | 2026-09-30 | 1.146.0 | only bound fields on the wire, gzip, the approuter's CSRF token |
| 0.3.0, 0.3.1 | 2026-09-29 | 1.145.0 | `abap2js`, apps from a package; the package is `@cap2ui5/cds-plugin` |
| 0.2.0 | 2026-09-28 | 1.145.0 | the client is `z2ui5_if_client` by its own names. Never reached npm |
| 0.1.0 | 2026-09-27 | 1.145.0 | the plugin |

What each runtime release brought is in
[Configuration: the runtime](../reference/configuration#the-runtime), with the
notes for moving from one minor to the next.

## Earlier documentation

This site is built from a release, so it describes one version. The pages as
they were for an earlier one are in the repository's history, where the
documentation lived at the top of its own repository at the time:

- [0.10](https://github.com/cap2UI5/cap2UI5/tree/5bb0444443196f13c3382fa763759b2a1bfeea2c/docs)
- [0.9](https://github.com/cap2UI5/cap2UI5/tree/97a95dd0975f619e92e69b2b9a304c0b12c9cb28/docs)
- [0.8](https://github.com/cap2UI5/cap2UI5/tree/6f6d94202428c10e0ea50eb0f99822254dfb1631/docs)
- [0.6](https://github.com/cap2UI5/cap2UI5/tree/9908d7504/docs)
- [0.5](https://github.com/cap2UI5/cap2UI5/tree/4de777449/docs)
- [0.4](https://github.com/cap2UI5/cap2UI5/tree/eb4187a75/docs)

## For coding agents

The build writes the pages as text beside the site:
[llms.txt](site:docs/llms.txt) is the index,
[llms-full.txt](site:docs/llms-full.txt) every page in one file.
