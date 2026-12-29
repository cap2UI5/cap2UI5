# Changelog

All notable changes to `@cap2ui5/agent` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the
versions [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the
version starts with 0, a minor release may break the API.

## [Unreleased]

- Released with the plugin, the translator and the samples under one version
  (0.12.0 is the first); the peer range on `@cap2ui5/cds-plugin` is that
  version's.

## [0.11.0] - 2026-12-22

- Support plugin 0.11.x. The MCP interface remains unchanged.

## [0.10.0] - 2026-12-21

- Align the plugin peer dependency with 0.10.0. The MCP interface is unchanged.

## [0.9.0] - 2026-12-21

### Changed

- **Versioned on its own**, no longer in lockstep with `@cap2ui5/cds-plugin`.
  It names the plugin as a peer `^0.9.0` - the plugin's minor it is built
  and tested with, as `plugin/README.md` asks of any package built on it -
  where it said `>=0.8.0`, which let npm pair it with a plugin minor that
  may break it.

### Fixed

- **An app's own event named `@…` skipped the policy**: every event with a
  leading `@` was taken for one of the client's own frontend actions, so
  `_event("@WIPE")` was sent to the backend under a `forbidden: ["*"]`, and
  in an app that says `agent: false`. Only the client's three actions
  (`@CLOSE_POPUP`, `@CLOSE_POPOVER`, `@BINDING_CALL`) skip it now.
- `purgeAgentLog( )` without `cap2ui5.AgentLog` in the model blamed
  `cds.requires.cap2ui5: false`, which does not remove it; it names the
  package's own model entry now. The README and ADR-009 say which switch
  removes which table.
- The README says what the policy restrains: the agent through this
  endpoint. An agent that holds the user's credential and another HTTP tool
  can post the roundtrip route itself; the README says how to give it a
  credential that route refuses. It also no longer calls the `Origin`
  check a defence against DNS rebinding, which it is not.

- **An app that says `agent: false` could be operated once another app
  navigated into it.** Whether an agent may reach an app was checked when it
  started a session; on the screens after that only the event rules applied,
  and an app with `agent: false` has none, so every event was allowed. Such
  an app now forbids every event on its screen, whichever app the session
  started with, and a session whose draft holds its screen is not restored.
- **A refused value reached `cap2ui5.AgentLog`.** The values an agent enters
  are never stored, but the refusal of one - "holds a number - "..." is
  none" - quotes it, and the refusal went into the log as it was. The agent
  is still told the value; the log keeps `<value>` in its place.

### Added

- The package. The agent endpoint, its audit log `cap2ui5.AgentLog` and
  `purgeAgentLog( )` were part of `@cap2ui5/cds-plugin` up to 0.8.0 (its
  CHANGELOG has their history). The settings are unchanged -
  `cds.requires.cap2ui5.agent` - and so is the table; what changes is that
  the endpoint is a package the project adds.
- An app's `agent` option is read when the apps are loaded: a wrong one
  fails the start, naming the app. `defineApp( )` used to refuse it itself;
  the plugin now keeps the option as given and needs nothing of this package.
