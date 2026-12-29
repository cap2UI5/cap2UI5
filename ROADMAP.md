# Roadmap

What comes first, and why in that order. The order is the point: the
project had a release pipeline across six repositories, a generator, a
second authoring API, an agent endpoint and a browser lab before it had one
productive deployment or one user who was not its author. This file turns
that around.

## Where it stands

- **Released:** 0.11.0 on npm (plugin, translator, agent endpoint; samples
  0.5.3), on `@abap2ui5/node-runtime` 1.152.0.
- **On `main`, not released: 0.12.0.** One repository and one version; one
  way to write an app (`defineApp`); the plugin on the runtime's versioned
  host contract; no imitation of the framework in a browser. The changelogs
  under `Unreleased` say what breaks. It needs a runtime that has
  `HOST_API` 1 - abap2UI5's next release - and is released when that is
  published (README, Releases).
- **Proven by tests in this repository:** the wire, restart in the middle
  of a navigation, three users interleaved in one process, PostgreSQL,
  `@sap/cds` 9 and 10, Chromium, the packages as installed, abap2UI5's
  protocol conformance suite, every sample against its ABAP original.
- **Not proven:** a productive landscape. Everything above ran on a
  developer machine or a CI runner, with mocked users, SQLite or a
  PostgreSQL container. HANA, XSUAA, an approuter in front of real
  identities, several instances behind a load balancer, a real tenant
  lifecycle: built and checked locally (`examples/stack`,
  `npm --workspace examples/stack run test:deployment`), never deployed.

## 1. One real deployment

Before anything else is built: `examples/stack` deployed to a BTP trial or
test subaccount - HANA Cloud, XSUAA, the approuter, two application
instances - and kept running.

Done when these are written down in `examples/stack/deployment/`, with the
commit and the dates:

- a roundtrip as a real user through the approuter, and a second user who
  cannot read the first one's draft;
- a restart of one instance in the middle of a navigation, answered by the
  other one;
- drafts expiring on HANA on the clock the user exit sets;
- a load run against two instances (`npm run bench:load`), with the numbers
  beside the PostgreSQL ones in `docs/parallel.md`;
- what did not work, as issues - here, or upstream where it is the
  runtime's.

This needs an account and a person; it is not something a pipeline can do.

## 2. One user who is not the author

One team that builds one app with it and says what was missing. Until
then, every feature below is a guess. What to ask them for: the first hour
(install, first app, first error message), and what they reached for that
was not there.

## 3. What upstream decides, upstream

The plugin is a host. Three things it depends on are abap2UI5's, and work
on them happens there first:

- **The host contract** (`HOST_API`): what a host may call. A need here
  that it does not cover is an export there, with its spec there.
- **Request state**: the framework keeps it in class data, one request at
  a time, swapped around `outside( )`. Real parallelism inside one process
  would be a change to that model - upstream's to make, if at all. Until
  then the answer to load is instances, and item 1 measures it.
- **The value format**: the plugin and the agent still build and read the
  runtime's boxes themselves (`abap.types` and a class's statics, in
  `plugin/lib/app/` and `agent/lib/policy.js` - `abi-gate.test.mjs` holds
  them). The framework classes the plugin once named are exports now; this
  is what is left of the transpiler's format on this side, and a candidate
  for the same treatment.

## 4. Then, and only on evidence from 1 and 2

Not started, deliberately:

- more of ABAP in `abap2js` (it translates 100 of abap2UI5's 145 samples
  today and refuses 45; the gallery's coverage report lists the refusals by
  reason) - driven
  by what a migrating team's classes need, not by the sample count;
- the agent endpoint beyond what it does now;
- anything that makes writing an app different from writing an abap2UI5
  app. That direction is closed: `defineScreen`, `control( )` and the
  generator were removed for it.

## Not planned

- A port of the framework to JavaScript (ADR-008).
- A JavaScript imitation of the framework's client for a browser lab. A
  page runs the real runtime or none.
- Releases between runtime releases, except to fix a defect of a release.
