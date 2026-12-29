# AGENTS.md — the cap2UI5 documentation (`site/`)

Guidance for AI agents and contributors. Read before making any change, after
the repository's own [AGENTS.md](../AGENTS.md).

## What this directory is

The VitePress documentation of cap2UI5: `docs/` holds the content,
`docs/.vitepress/config.mjs` the nav and sidebar, `scripts/` the checks and
generators. Until 0.12 it was a repository of its own (cap2UI5/docs) that
checked itself against clones of two others; now it is a workspace of the
repository it describes, and is checked against the checkout it is in.

Dependencies are installed at the repository root (`npm install` there — a
workspace; there is no `npm ci` in `site/`). From `site/`:

```bash
npm run docs:dev      # the dev server
npm run docs:build    # reference.mjs, the VitePress build, llms.mjs → docs/.vitepress/dist
npm run check         # verify-refs, then the build — before every commit
npm run check:ci      # the same with verify-refs --require-checkout — what CI runs
```

CI is the repository's (`.github/workflows/ci.yml`, job `site`): it runs
`npm --workspace site run check:ci` with `SITE_BASE=/cap2UI5/` and then
`node scripts/build-site.mjs --skip-build`, which assembles the one published
site and checks that the landing page's and the gallery's links into the
documentation resolve. This directory has no workflows of its own.

## One site, and where it is served

`scripts/build-site.mjs` (the repository's) puts the landing page (`home/`)
at `<base>/`, this documentation at `<base>/docs/` and the samples gallery at
`<base>/samples/`. `<base>` is the environment variable `SITE_BASE` (`/`
unless set; `/cap2UI5/` for the repository's GitHub Pages), the origin is
`SITE_ORIGIN` (`https://cap2ui5.github.io` unless set). `scripts/site.mjs`
reads both; `config.mjs` (base, sitemap, icons, nav) and `llms.mjs` take them
from there. **Nothing may hard-code the host or the path**:

- In Markdown, link the landing page and the gallery as
  `[text](site:samples/?mode=both#494)`, `[text](site:)` — `config.mjs`
  rewrites `site:` to the base. `site:docs/llms.txt` reaches a built text
  file.
- In `config.mjs` and frontmatter, a link out of the documentation is
  `/../samples/` with `target: _self` (VitePress prefixes its own base).
- verify-refs reports a `https://cap2ui5.github.io/…` link, and a link to one
  of the repositories that moved in (`cap2UI5/samples`,
  `cap2UI5/samples-stack`, `cap2UI5/docs`, `cap2UI5/cap2UI5.github.io`).

The landing page and the gallery link these pages, so they must keep their
paths: `guide/getting-started`, `guide/versions`, `guide/vs-abap2ui5`,
`guide/delivery`, `guide/migration-from-abap2ui5`, `api/generated`, and
`guide/<id>` for every guide id in the samples catalogue (`data-binding`,
`navigation`, `popups`, `views`, …). `build-site.mjs` fails when one is gone.

The site is deployed from a release tag, so what is online describes what
`npm install` gets. There is one documentation — no "Stable" and "Next"
sections, no second API reference.

## What verify-refs checks

`scripts/verify-refs.mjs` checks that

- every path named in the prose exists in this checkout,
- every `?app_start=` names an app something registers with `defineApp`,
- every `z2ui5_*` name is a class or interface of the framework — or an app
  `samples/` or `examples/` registers,
- every `require("@cap2ui5/cds-plugin")` or `import { … } from
  "@cap2ui5/cds-plugin"` **inside a code fence** names only what the package
  really exports; `import { type X }` is checked against `plugin/index.d.ts`
  (and two dead packages are reported, in either form: the port's
  `abap2UI5/…` and the plugin's old name `cap2ui5`, a deprecated placeholder
  on npm),
- every `cds.requires.cap2ui5.<option>` is an option the plugin defines
  (`plugin/package.json` and the `KNOWN` list in `plugin/lib/config.js`), and
  0.1.0's `cds.cap2ui5.<option>` is reported,
- every `"@cap2ui5/cds-plugin": "^x.y"` in a manifest example is the plugin's
  version,
- every `1.x.y` release number is the pinned runtime release, or a number
  `docs/.verify-refs-ignore` explains,
- no link names the site's host or a moved repository,
- every internal anchor exists.

Where the truth is: the checkout this directory is in (`CAP2UI5_DIR`
overrides it), and for the framework's classes `runtime/downport/` of that
checkout — the ABAP the runtime was transpiled from, which
`scripts/assemble-runtime.sh` puts there and git ignores. `ABAP2UI5_DIR`
names an abap2UI5 checkout (its `src/`) instead. **A fresh clone has no
`runtime/downport/`**: verify-refs then skips the class check and says so —
right on a laptop, wrong in CI, so `--require-checkout` (`npm run check:ci`)
fails instead of skipping.

Exceptions — placeholder class names, version numbers that are history — go
in `docs/.verify-refs-ignore`, **with a reason**. An unexplained entry there
is indistinguishable from suppressing a real defect.

## Generated pages

`scripts/reference.mjs` generates `docs/api/generated.md` (git ignores it)
from this checkout's `plugin/index.d.ts` before each build — one section, the
signatures of the version the site describes, linked at the commit they were
read from. It asserts only what would mean the file was not parsed: that
`Client` has `_bind`, `_event`, `view_display`, `check_on_navigated`, and that
`defineApp` is exported. `scripts/llms.mjs` exports the built pages as
`llms.txt` and `llms-full.txt`.

## Ground truth — one repository, one version (2026-12)

When documenting paths or linking sources, these are the facts (verify against
the checkout, don't guess):

| | |
|---|---|
| [cap2UI5/cap2UI5](https://github.com/cap2UI5/cap2UI5) | everything: `plugin/` (`@cap2ui5/cds-plugin`), `abap2js/` (`@cap2ui5/abap2js`), `agent/` (`@cap2ui5/agent`), `samples/` (`@cap2ui5/samples` and the gallery, `samples/gallery/`), `examples/bookshop/`, `examples/stack/`, `site/` (this), `home/` (the landing page), `docs/adr/`, `runtime/`, `scripts/` |
| [abap2UI5/abap2UI5](https://github.com/abap2UI5/abap2UI5) | the framework itself, in ABAP. Downported and transpiled, it is published as `@abap2ui5/node-runtime` |
| cap2UI5/.github | the organization's profile and community files. Its roadmap is replaced by the repository's [ROADMAP.md](../ROADMAP.md) |

`samples/` was cap2UI5/samples, `examples/stack/` was cap2UI5/samples-stack,
`site/` was cap2UI5/docs and `home/` was cap2UI5/cap2UI5.github.io. Link them
as `https://github.com/cap2UI5/cap2UI5/tree/main/<directory>`. The earlier
states of these pages are in this repository's history (the archive links on
`guide/versions.md` name commits).

**One version.** The four packages share one version, `0.12.0` in this
checkout, and the samples' peer range is `^0.12.0`. A cap2UI5 release follows
a release of `@abap2ui5/node-runtime`; all four packages go out under one tag
`v<version>` (`.github/workflows/follow-runtime.yml` opens the release pull
request with `node scripts/release.mjs follow-runtime`;
`node scripts/release.mjs check` is the gate: one version everywhere, the
runtime pinned exactly).

**0.12.0 is not released yet.** The newest release on npm is 0.11.0 (plugin,
translator, agent; samples 0.5.3, peer `^0.8.0 || ^0.9.0 || ^0.10.0 ||
^0.11.0`), on `@abap2ui5/node-runtime` 1.152.0. 0.12.0 needs a runtime that
exports `HOST_API` 1 — the first runtime release after abap2UI5 1.153.0,
whose number is not known. **Never write a runtime number as 0.12.0's pin**;
the release pull request sets it. Until then `plugin/package.json` in a
checkout may name 1.152.0 (committed) or the version of a locally assembled
upstream build (the README's setup, not committed) — verify-refs passes in
both states because 1.152.0 and 1.153.0 are in the ignore file, each with what
it may be named as.

The site describes this checkout, and marks what a reader cannot install yet
as **not released yet** wherever it stands. Do not present an unreleased thing
as installable. When 0.12.0 is released, move these marks (and replace the
ignore entries for the two numbers as their comments say):

- `docs/guide/versions.md` — the section "0.12.0 — not released yet" and the
  table of published releases
- `docs/guide/upgrade-012.md` — the warning at the top
- `docs/guide/getting-started.md` — the info box in the install step, the tip
  about the samples
- `docs/guide/project-structure.md` — the peer range example
- `docs/guide/roadmap.md`, `docs/guide/troubleshooting.md` — "from 0.12.0 on"
- `docs/reference/configuration.md` — the `require_overlap` box, the runtime
  table's last row, "Upgrading from 0.11 to 0.12.0", "One roundtrip at a time"
- `docs/reference/deployment.md` — "Pin the plugin", the scaling bullet
- `docs/reference/architecture.md` — the host contract paragraph

Older pins are named only with the cap2UI5 version they belong to, and are in
`docs/.verify-refs-ignore` for that reason.

### What changed when

0.6.0 added `cds.requires.cap2ui5.timeout` (an async `main( )` is given up
with a 504 after a minute), the warning when a roundtrip had to wait,
`purgeDrafts`, and the windowed table in its first, framework-driven form.
0.7.0 added `t.ref( )`. 0.8.0 follows abap2UI5 1.151.0: wire protocol 3
(`S_FRONT.VIEWS` / `NAV` / `ACTIONS`, `S_FRONT.ROUTE`), the app-driven
`client.window_bind_tab({ val, total, event, window })` without
`window_get_row( )`, no `_bind_edit( )` and no `*_model_update( )`, the new
client methods (`check_on_nav_back`, `get_nav_tag`, `check_nav_pending`,
`get_start_param`, `timer_set`, `timer_stop`), in-place changes of a table or
structure field kept, a draft chain pruned to two rows, and no
`cds.requires.cap2ui5`-option `accelerate` any more. 0.9.0 removed
`client.window_bind_tab( )` and `client._event_client( )` again with abap2UI5
1.152.0, and made `get_app( )` and `app_state_get_href( )` asynchronous.

In 0.9.0, `@cap2ui5/agent` and `@cap2ui5/abap2js` became packages of their
own; the agent contributes `cap2ui5.AgentLog` and the MCP tools
(`cds.requires.cap2ui5.agent` enables the endpoint). From 0.8.0 on the runtime
owns `exclusive( )`, `withSession( )` and `compress( )`.

0.12.0 (not released yet): the plugin boots through the runtime's host
contract only (`HOST_API` 1: `initialize({ draftStore, serializer })`,
`run( )`, `exclusive( )`, `outside( )`, `withSession( )`, the interop
functions) and no longer imports the runtime's transpiled modules to do so. A
roundtrip always gives the framework to the next one while it waits (the
database, an async `main( )`); the framework's own code still runs one request
at a time per process, and on SQLite whole roundtrips take turns. Removed:
`defineScreen`, `control( )`, the setting `require_overlap` (fails the start),
the `cap2ui5` commands other than `abap2js`, the `create-cap2ui5` generator,
the gallery's code lab and studio.

Up to 0.2.0 the plugin was the unscoped
package `cap2ui5`. On npm that name is now only a deprecated placeholder,
`cap2ui5@0.0.1-placeholder` (since 2026-09-30, cap2UI5/cap2UI5#97): no `main`,
and a `cap2ui5` bin that prints where to go and exits 1. It installs nothing an
app can use (0.2.0 never reached npm), so the site names it only as the old
name. What did NOT change name: the
configuration `cds.requires.cap2ui5`, `cds add cap2ui5`, the bin `cap2ui5`
(`npx --no-install cap2ui5 abap2js`), the entity `cap2ui5.Drafts` and the
logger `cap2ui5`. The runtime package was renamed from
`@abap2ui5/runtime` before its first publish — the old name never existed on
npm, and on the site it appears only in prose that says it is the old name.

The port's four repositories — `builder-abap2UI5-js` (the ABAP→JS transpiler
and its conformance gate), `builder-cap2UI5`, `builder-cap2UI5-web` and
`web-cap2UI5-build` (which generated the old CAP application and the
playground) — are archived or being archived, and nothing consumes their
output. Do not link them: an archived repository may be deleted. Their decision
records live in `docs/adr/` of the repository.
There is no generated app, no vendored `core/`, no mirrored `app/z2ui5/webapp`.

There is **no static frontend route** and no `webapp` option either. The
roundtrip route serves the frontend itself — up to 0.7.0 embedded in the page
a GET answers with, from 0.8.0 on as a bundle that page loads from the same
route (`?z2ui5-bundle=<hash>`; measured 194 kB, 57 kB gzipped, the page
9.7 kB) — so the plugin serves no frontend files (`/z2ui5/webapp/index.html` answers 404, and
cap2UI5's `scripts/consumer-test.mjs` asserts it). `plugin/package.json`
defines `apps`, `roles` and `routes` under `cds.requires.cap2ui5` (next to
CAP's own `model`); the plugin also reads `body_parser.limit`, `compression`,
`timeout`, `max_values`, `max_in_flight`, `queue_timeout` and `agent`, whose
defaults are in `plugin/lib/config.js`. A key the plugin does not know fails
the start since 0.9.0 — and so do `accelerate` (removed with 0.8.0),
`require_overlap` (removed with 0.12.0) and 0.1.0's top-level `cds.cap2ui5`,
each with a message that says what to do. The site teaches only
`cds.requires.cap2ui5`.

Path conventions inside the repository:

- `plugin/` — the CAP route, `cap2ui5.Drafts`, `defineApp`, the client and the
  boot through the runtime's host contract (`plugin/lib/runtime.js`)
- `abap2js/` — the translator, including `bin/cap2ui5.js`
- `agent/` — the MCP endpoint, policy, `cap2ui5.AgentLog` and audit helpers
- `samples/` — abap2UI5's samples as apps (`samples/srv/apps/`), the pin of
  the ABAP they are translated from (`samples/ABAP2UI5_SAMPLES_PIN`) and the
  gallery (`samples/gallery/`: `index.html`, `migrate.html`)
- `examples/bookshop/` — the CAP example with apps in `examples/bookshop/srv/apps/`
- `examples/stack/` — OData, RFC, workflow, HANA, approuter against mocks;
  `WORKSHOPS.md`
- `test/project/` — integration fixtures and tests
- `runtime/` — a stand-in for `@abap2ui5/node-runtime`. Only `package.json`
  and `README.md` are committed; `srv/` (the package's entry point), `output/`,
  `setup/` and `downport/` are **assembled** and gitignored. There is no
  `webapp/`
- `home/` — the landing page
- `docs/adr/` — the decisions, ADR-008 being the cutover

What a READER's project looks like is a different thing and must not be
confused with the above: they install `@cap2ui5/cds-plugin`, write apps in
`srv/apps/` (configurable via `cds.requires.cap2ui5.apps`), may add packages that bring
apps (`@cap2ui5/samples` for one), and get the route (which serves the
page and the UI5 frontend) and the draft entity from the plugin. A project from
`cds init --nodejs` is an ES module project, so the site's examples `import`
from `@cap2ui5/cds-plugin`; a `require` in a `.js` file there fails the whole runtime
boot. `srv/`, `db/` and `app/` in the prose are
therefore **their** paths, which is why verify-refs does not check them
against the cap2UI5 repository.

## Rules

- Recommend `srv/apps/` as the place for apps — it is the plugin's default.
- The framework's own classes are **not a supported import**. Importing
  `@abap2ui5/node-runtime/output/…` technically works — the package exports
  `./output/*` — but it couples an app to transpiler output. A JS app imports
  `@cap2ui5/cds-plugin` and nothing else. Since 0.2.0 that is enough: the
  client an app's `main( client )` receives is `z2ui5_if_client` by its own
  method names, and the plugin exports `z2ui5_cl_ui5_view_builder` and the
  interface's constants. `client.raw` is the escape hatch to the transpiled
  `z2ui5_if_client`.
- Teach the client by its ABAP names (`client.check_on_navigated()`,
  `client._bind("name")`, `client.view_display(xml)`). The 0.1.0 names
  (`c.isDisplay`, `c.bind`, `c.view`, …) throw since 0.2.0 and appear only
  where a page explains migrating from 0.1.0.
- Measure before documenting a framework behaviour. The runtime is upstream's
  ABAP running on open-abap, and not everything upstream does works here —
  the user exit is discovered by a class-repository lookup in ABAP and had to
  be given a host-side registration (`defineExit`) instead. Boot the runtime
  and check rather than porting a claim from abap2UI5's documentation.
- Write the translator as `npx --no-install cap2ui5 abap2js`, never a bare
  `npx cap2ui5`. The unscoped npm name `cap2ui5` holds only a placeholder;
  use `--no-install` to run the bin from `@cap2ui5/abap2js`.
  Pages that show translation should mention this development dependency.
- One way to write an app: `defineApp` with one `main(client)`. `defineScreen`
  (0.9.0 to 0.11.0), `control( )` and the `cap2ui5` commands `create`,
  `add`, `doctor`, `check`, `upgrade` (0.10.0, 0.11.0) are removed with
  0.12.0; they appear only where a page says they went
  (`guide/upgrade-012.md` above all).
- Nothing on this site runs an app in the browser, and no page may link
  `lab.html` or `studio.html`: the gallery's code lab and studio are removed.
  The gallery runs a sample's ABAP original in abap2UI5's browser playground
  and shows the translation; a cap2UI5 app needs a CAP server.
- Link the landing page and the gallery with `site:` (see above), never with
  a host name; link moved repositories as directories of cap2UI5/cap2UI5.
- Run `npm run check` in `site/` before committing — verify-refs catches
  stale references, the VitePress build catches dead links.
