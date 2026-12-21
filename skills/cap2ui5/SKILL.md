---
name: cap2ui5
description: Build, port or test server-driven SAPUI5 apps inside SAP CAP projects using @cap2ui5/cds-plugin. Use for defineApp, abap2UI5 migration and MCP handover. Regular freestyle UI5 projects use a different architecture.
---

# cap2UI5

Check the installed plugin and CAP versions, module format, app directory and
existing service definitions before editing. The published 0.8 line bundles
the translator and agent. In the split workspace they are optional packages.
Use the declaration file and changelog for the version being targeted.

## Start with a runnable example

Copy assets/counter.mjs to an unused file in srv/apps. Change the registered
app name too. For a typed app on a build exporting defineScreen, compile
assets/search.ts into the app directory. Keep source and emitted files
separate. Use the existing service for domain operations and project only
the columns the screen consumes.

- Render on check_on_navigated(), including returns from child apps.
  Load initial data once on check_on_init(). Use events for refresh.
- Use lowercase draft fields. Pass field names to _bind and event names
  to _event. A bound field is editable client input. Validate business rules
  in the CAP service. Keep service handles and intermediate rows out of drafts.
- The framework replays view commands after main. Await asynchronous methods
  such as app_state_get_href(). Use small pages for long tables.
- For a port, keep the ABAP original intact. Run the installed translator with
  npx --no-install cap2ui5 abap2js into a temporary directory, inspect refusals
  and compare navigation, field values and events with the original.
- For MCP use an explicit event policy. Hand a confirm event to the human
  at the returned URL. Do not retry it under a different event name.

## Verify the result

Run the project's test suite. Exercise initial display and one event using
the draft ID from the previous response. Verify the actual rendered view
when editing bindings. In the framework checkout run npm run test:starter,
npm run test:types and npm run test:browser. Use the versioned client reference
at https://cap2ui5.github.io/docs/api/generated for signature lookup.
