# Changelog

All notable changes to `@cap2ui5/cds-plugin` - `cap2ui5` up to 0.2.0 - are
recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the versions
[Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the version
starts with 0, a minor release may break the API.

## [Unreleased]

### Changed

- **Breaking: the plugin runs on the runtime's versioned host contract, and
  on nothing else.** `@abap2ui5/node-runtime` now says which shape its host
  exports have (`HOST_API`), takes a host's draft store and serializer as
  options of `initialize( )` and offers one request as `run( )`. The plugin
  asks for that number once, at boot, and boots through those exports: it no
  longer imports the runtime's `srv/framework.mjs` to call
  `z2ui5_cl_ui5_srv_draft=>set_instance( )`, `set_serializer( )` and
  `cl_express_icf_shim.run( )` itself, and it no longer asks function by
  function what the runtime it found can do. The second code path for a
  runtime without interop or without `outside( )` (1.152.0 and before) is
  gone with it - `lib/host-contract.js`, the plugin's own copy of the
  transpiler's class format in `lib/abi.js`, the serial fallback in
  `lib/turn.js`. A runtime that speaks another contract is refused at
  startup, by a message naming both versions. Consequence: this version needs
  a runtime that has `HOST_API` 1.
- **No framework class is addressed by its name for what the runtime
  exports.** The user exit is installed with the runtime's `setExit( )`; the
  draft store takes the expiry, the chain window and the "not found"
  exception from `draftExpiryHours( )`, `draftChainWindow( )` and
  `draftNotFound( )`; a class is looked up with `classOf( )`, described by
  `classInfo( )`, and the view builder's values are the runtime's `box`.
  These exports were added to `HOST_API` 1, which an addition does not
  raise - so the plugin asks for them by name at startup and refuses a
  runtime that lacks one, naming it. What the plugin still builds and reads
  itself is the value format of an app's state (`abap.types`, in
  `lib/app/`).
- **A roundtrip always gives the framework to the next one while it waits**
  for the database or an async `main( )`. That was so only where the runtime
  had `outside( )`; it is part of the contract now, so there is one behaviour
  to test and to reason about under load.

- **The approuter test runs on `@sap/approuter` 24, over TLS.** From 24.0.0
  on the approuter's session cookie is `__Host-JSESSIONID`, which is `Secure`,
  and it answers plain HTTP with `403`. The test starts the approuter with a
  self-signed certificate (made by `openssl` for the run) and holds the
  cookie's name and flag; the CSRF handshake behind it is unchanged. Nothing
  changes in the plugin. A local approuter over `http://` needs TLS or
  `SESSION_COOKIE_HOST_PREFIX=false` - see Troubleshooting.

### Removed

- **Breaking: `cds.requires.cap2ui5.require_overlap`.** It refused a runtime
  that could not overlap roundtrips; there is none left to refuse. The
  setting fails the start with a message that says to remove it.

- **Breaking: `defineScreen` and `control( )` are gone.** An app is one class
  given to `defineApp`, with one `main( client )` - the shape an abap2UI5 app
  has, and the one abap2UI5's documentation, samples and tooling describe.
  Two ways to write an app meant two things to document, type, test and keep
  in step with upstream. A `defineScreen( name, { state, locals, view, events } )`
  becomes a class whose fields are what `state( )` returned and whose `main( )`
  renders on `client.check_on_navigated( )` and branches on
  `client.check_on_event( "NAME" )` otherwise; `control( parent, "Button", { text } )`
  is `parent.ele( "Button" ).a({ n: "text", v })` on the view builder.
  `examples/bookshop/srv/apps/books.js` is one such screen, rewritten.

## [0.11.0] - 2026-12-22

- Optional queue_timeout in milliseconds rejects expired waiters before opening a transaction.

## [0.10.0] - 2026-12-21

- Typed screen events, a control builder and OpenTelemetry metrics for admission wait, queue depth, rejection, active requests, duration, draft bytes and process RSS.

## [0.9.0] - 2026-12-21

### Added

- Optional `defineScreen` with typed state, request-local dependencies, a
  view and named event handlers. Existing `defineApp` calls stay unchanged.
- Runtime adapter v1 checks the host and framework at startup. Set
  `require_overlap` to require cooperative scheduling and `max_in_flight`
  to reject excess work with 503.
- Roundtrips wait in arrival order for capacity before acquiring a database
  connection. The number admitted follows the configured pool size.

### Changed

- **It hosts `@abap2ui5/node-runtime` 1.152.0 (abap2UI5 1.152.0)** - 0.8.0
  hosted 1.151.0. What an app sees:
  - **Breaking: `client._event_client( )` is gone**, as it is from
    `z2ui5_if_client`. `follow_up_action( )` in a view attribute is the same
    handler: `client.follow_up_action({ val, view, t_arg })`. abap2js
    refuses `client->_event_client( )` the same way, because the interface
    no longer has it.
  - `message_box_display( )` without a type shows UI5's information box: the
    action on the wire is `["MESSAGE_BOX", "information", text]`, not
    `"show"`. Pass `type` for another kind of box.
  - A roundtrip on a draft that does not exist, has expired or is someone
    else's is answered with `410` (`NO_DRAFT_ENTRY_OF_PREVIOUS_REQUEST_FOUND -
    the session expired: ...`) instead of a `500` with the exception, and
    the browser shows "Session expired - restart the app". Another user's
    draft gets the same answer as one that does not exist.
  - The rest of abap2UI5 1.152.0 comes with it, among it binding of
    SORTED/HASHED tables, READ-ONLY attributes no longer written from the
    browser, and the frontend's error handling (see abap2UI5's changelog).

- **A roundtrip is one transaction of the project's database.** The draft
  and every row the app wrote through `cds.ql` commit together, and the
  browser is answered only once they have: a roundtrip that fails - an app
  that throws, a `main( )` given up after `timeout`, a framework error -
  rolls back what the app wrote, and an `async main( )` that carries on after
  its 504 cannot write any more ("Transaction is rolled back"). Before, every
  statement committed on its own, so an app that inserted a row and then
  threw left the row behind while its user saw an error.
- **A roundtrip that waits gives the framework to the next one** - with a
  runtime that has `outside( )` (abap2UI5 after 1.152.0). The draft store's
  queries, an `async main( )` and the exit hooks run outside the framework's
  one turn, so another user's roundtrip runs meanwhile instead of queueing
  behind a slow query. On SQLite roundtrips still take turns - each is a
  transaction, and SQLite has one connection. With 1.152.0 nothing changes.
  After an `await` in `main( )`, `client.raw` goes back into the framework in
  the roundtrip's own state; called once the roundtrip is answered, it
  throws instead of touching another user's. The log's warning now names a
  roundtrip that came in behind others and took a second or more
  ("a roundtrip took ... ms behind ... other(s)").

- **Breaking: `client.get_app( id )` and `client.app_state_get_href( )` are
  asynchronous** - `await` them, in an `async main( )`. `get_app( id )` used
  to answer a handle that could be written but not read, since the draft was
  only loaded after `main( )`; awaited, the app is there, and its fields read
  as well as write. `app_state_get_href( )` was asked before every `main( )`,
  and the mark the framework sets with it - keep this draft, a link names it -
  was taken back from the framework's internals afterwards; now it is asked
  when the app asks. Unawaited, either one throws and says so, instead of
  `[object Promise]` in a field.
- **An error in a call made after `main( )` names the line that made it** -
  "made by main( ) at srv/apps/my-app.js:12:7". The commands the client
  records are made when `main( )` has returned, and their errors used to point
  into the plugin.

- **The plugin registers its classes through the runtime's `registerClass( )`**
  where the runtime has one (abap2UI5 after 1.152.0): apps, the draft store
  and the exit, their attributes, the signatures the client reads, the typed
  references. The transpiler's class format is the runtime's to keep, tested
  there against what the transpiler emits; `lib/abi.js` has the same
  functions for 1.152.0 and before. An app's attributes are the class's, read once when
  it is defined - an instance with other fields than the first is refused,
  where before the last instance built rewrote them for every other one.

- **Multitenancy and the approuter are tested.** A project with
  `@sap/cds-mtxs` and two subscribed tenants keeps each tenant's drafts in
  the tenant's database, and a draft id from the other tenant finds nothing
  (`mtx.test.mjs`). Behind a real `@sap/approuter` with an `xsuaa` route and
  its CSRF protection on, the frontend fetches the token after the first
  `403` and the roundtrip is answered (`approuter.e2e.mjs`, with the browser
  test). The README said both only from reading the code.

### Fixed

- `index.d.ts`: `get_app( { } )` - no id - is typed as the running app,
  which it returns, not as a Promise. The README's sample peer range for a
  package with apps was `^0.3.0`; it is `^0.9.0`.
- **One request could hold every user's roundtrip for minutes.** Before
  `main( )` runs, every name in the page's query is asked of the framework's
  `get_start_param( )`, which reads the whole query again per name - inside
  the turn, where `timeout` does not apply. A query of 2000 names took 27
  seconds; it is the first 64 names now, and `get_start_param( )` answers ""
  for the rest.
- **An `async main( )` that threw could stop the server.** Where a framework
  call it had started (`client.get_app( id )`) still waited on the database
  - PostgreSQL, HANA - its rejection was unhandled for that long, and
  `cds serve` shuts down on one. It is handled from the start now, and the
  roundtrip still answers 500.
- A synchronous `main( )` that started `get_app( id )`,
  `app_state_get_href( )` or a `client.raw` call left it running beside the
  draft write, into the next roundtrip. It is waited for now; `get_app( id )`
  and `app_state_get_href( )`, whose answer such a `main( )` cannot await,
  refuse the roundtrip with the `await` named - as the README always said.
- A setting under `cds.requires.cap2ui5` the plugin does not know -
  `"timout"`, `"limit"` where `body_parser.limit` is meant - fails the start,
  as a misspelling would otherwise do nothing.
- `purgeDrafts( )` from a scheduled job asks the user exit for the expiry in
  the framework's turn: outside a roundtrip, the exit's context was whichever
  request was in the framework, or the last one.
- **A body of hundreds of thousands of values held the whole process.** The
  framework parses the model before any app runs, and its parser's time
  grows faster than the count: 300,000 values in 600 KB blocked the event
  loop - OData included - for 48 seconds. A roundtrip of more than
  `max_values` (new setting, 50,000) is answered `413` before it reaches the
  framework; the agent's roundtrips are counted too.
- **A value a field cannot hold is refused, naming the field**, where it was
  rounded, blanked or sent as something the frontend cannot read:
  - `NaN` and `Infinity` into a number field - they reached the wire as
    `NaN`, which is no JSON.
  - A fraction into a field typed from an integer initial value
    (`total = 0`): `19.99` read back as `20`, and a `cds.Decimal` as
    PostgreSQL answers it, `"12.50"`, as `13`. Declare `t.float( )` or
    `t.packed( )` for one.
  - Into an abap_bool, anything but `true`/`false`, `"X"`/`" "` and `1`/`0`:
    `" "` (abap_false) and `"false"` were `true`.
  - `t.table( )` of a scalar, and two keys that differ only in case.
- `""` into a `t.date( )` or `t.time( )` is the initial value, as `null` is -
  it was eight blanks, which is not initial.
- A `null` parameter of a client method is a parameter not given - a text
  parameter carried it as `"null"`.
- **What an app hands another app arrives as it was written:**
  - `await client.get_app( id )`: an array or object read from it and
    changed in place - `a.rows.push(…)`, `a.st.x = …` - was lost; only a
    top-level assignment arrived.
  - `nav_app_call( new App( ) )` ran the app's field initializers only for a
    name or a class; a field written on the instance failed the roundtrip.
    Both now work as by name, the written fields as presets.
  - A structure preset into a transpiled ABAP app's attribute -
    `nav_app_call( )`'s fields, a write to `get_app( )` - was copied by
    position: `{ classname, url }` landed in `url` and `btn_text`. It goes
    by component name.
  - `nav_app_leave({ r_data: [] })` - a picker left with nothing selected -
    and a list of scalars failed the roundtrip; they are a table of strings
    (of integers, where every value is one) - at any depth, so
    `r_data: { ids: [] }` is a structure with a table in it.
- **A user exit hook that throws refuses the request**, where the framework
  defaults stood: the exit is where a project tightens the
  Content-Security-Policy, the security headers and the CSRF gate.
- A draft belongs to the user id exactly as CAP names it: an id with a
  trailing blank continued the drafts of the id without.
- `index.d.ts` knows what runtime 1.152.0 has: `message_box_display( )`'s
  `icon`, the events `cross_app_nav_get_links`, `set_app_full_width` and
  `stop_timer`, and `cs_window_reason`.

- **A `t.ref( )` field failed with "Casting failed, types not compatible"**
  on a runtime built with `@abaplint/runtime` 2.15 (abap2UI5's `main` after
  1.152.0). That version tells `TYPE REF TO data` apart by a `generic` flag
  and checks `?=` against the type of every other reference. The plugin made
  its references without the flag, so they read as `REF TO c`. They are now
  made as the transpiler declares them (`lib/abi.js` `genericDataRef( )`),
  and `abi-gate.test.mjs` compares them with a transpiled `REF TO data`.

- **A draft written again under its id failed on PostgreSQL** with
  "current transaction is aborted". The store inserted first and, on a key
  collision, read the row to decide between an update and "not found" - but
  PostgreSQL aborts the transaction a failed INSERT ran in, so that read
  failed too. The row is now read first (one primary-key lookup per
  roundtrip); what the store answers is unchanged: an update for the
  draft's owner, "not found" for anybody else. CI now runs the suite on
  PostgreSQL as well as SQLite.

### Removed

- **Breaking: `client.window_bind_tab( )` is gone**, with the types
  `WindowRequest`, `BindTabSort` and `BindTabFilter`. abap2UI5 removed the
  windowed table from its `main` after 1.152.0 (`window_bind_tab( )`,
  `ty_s_window_request`, `cs_window_reason`, the frontend's `/__WINDOW` and
  its request event), and the client follows the interface - ahead of the
  runtime this version pins, 1.152.0, which still declares the method: a
  call fails as a call to any name the client does not have. Page in the
  app instead: bind the rows the screen shows with `_bind( )` and read the
  next page on an ordinary event. `client.cs_window_reason` is still read
  from the pinned runtime, as every constant is, and goes with the next
  runtime bump.
- **The agent endpoint moved to its own package, `@cap2ui5/agent`.** A
  project that uses it adds `npm add @cap2ui5/agent`; the setting
  `cds.requires.cap2ui5.agent`, the endpoint and the table
  `cap2ui5.AgentLog` are unchanged. Where the setting is on and the package
  is missing, the start fails and names it. `purgeAgentLog( )` is
  `require("@cap2ui5/agent").purgeAgentLog` now. `defineApp( )` still takes
  the `agent` option; the endpoint checks it when the apps are loaded, and a
  wrong one fails the start, as it failed `defineApp( )` before.
- **The translator moved to its own package, `@cap2ui5/abap2js`.**
  `require("@cap2ui5/cds-plugin").abap2js` / `Abap2jsError` and the
  `cap2ui5` command are gone from this package; add
  `npm add -D @cap2ui5/abap2js` and the command is
  `npx --no-install cap2ui5 abap2js` as before, the functions
  `require("@cap2ui5/abap2js")`. `@abaplint/core` is no longer an optional
  peer of the plugin - it is a dependency of the translator, so a project
  that only serves apps never installs it, and one that translates no longer
  adds it by hand.

- **The 0.1.0 settings key `cds.cap2ui5` is no longer read.** A project that
  still sets it fails to start, with a message naming
  `cds.requires.cap2ui5`. Ignoring it instead would have let its `requires`
  fall back to the default role, `authenticated-user` - an upgrade that
  quietly widened who may call. Move the settings, and `requires` as
  `roles`.

## [0.8.0] - 2026-11-27

### Changed

- **It hosts `@abap2ui5/node-runtime` 1.151.0 (abap2UI5 1.151.0)** - 0.7.0
  hosted 1.149.0. 1.151.0 breaks the roundtrip's wire (protocol 3) and the
  windowed table, and the client follows the interface in both directions.
  What an app has to change:
  - **The windowed table is the app's.**
    `client.window_bind_tab({ val, total, event, window })` binds a result
    the APP loads a window at a time: the field holds the rows loaded so
    far, `total` how many there are in all (a number, or the name of a
    number field the framework reads anew for every response), and the list
    binding's requests - more rows, a sort, a filter - arrive as the app's
    event `event` with the request in `client.get( ).r_event_data`
    (`{ path, reason, skip, top, t_sort, t_filter }`). The framework no
    longer sorts, filters or counts: `t_sort` and `t_filter` are no
    parameters any more, and **`client.window_get_row( )` is gone** - the
    rows are what the browser shows, so a position is the index.
  - **`client._bind_edit( )` and the `*_model_update( )` no-ops are gone**,
    as they left `z2ui5_if_client`: `_bind( )` is the one binding, and a
    call of a `*_model_update( )` did nothing and is deleted - left in, it
    fails ("is not a function"), as it fails to compile in ABAP.
  - `client.hash_set( )` and `client.hash_replace( )` write the URL only for
    an app that owns the hash - a listener registered with
    `cs_event.hash_attach_changed` - as abap2UI5 1.151.0 decides.
- It boots the runtime through the package's own entry point instead of
  through `output/init.mjs`: `initialize( )` boots it, `exclusive( )` queues
  the roundtrips, `withSession( )` keeps the stateful sessions per CAP user
  and `compress( )` gzips the answers. The plugin's own copies of the last
  three (`lib/sessions.js`, `lib/compression.js`, the queue in
  `cds-plugin.js`) are gone; what they did is unchanged, with two
  differences that come with upstream's `compress( )`: a roundtrip's JSON is
  compressed off the main thread, and 16 compressed pages are kept instead
  of 8. The user exit `defineExit( )` registers is installed through
  `z2ui5_cl_ui5_user_exit=>set_instance( )`, the framework's seam for a
  host, instead of through the class's protected class-data.
- The parameters of the client's methods - their names, the preferred one,
  the required ones - are read from the hosted runtime's own
  `z2ui5_if_client` instead of from a table in the plugin that restated
  them. The message for an unknown parameter now names the runtime it was
  looked up in.
- The agent endpoint's client is abap2UI5/mcp-server's at 7906a2f, which
  reads protocol 3; a session lost in a restart, and the handover link, are
  restored through `S_FRONT.ROUTE`, as the frontend's router sends a route.
- `abap2js` translates `window_bind_tab( )` as above - `total = mv_total`
  goes by the attribute's name - and refuses `window_get_row( )` and
  `_bind_edit( )`, which the interface no longer has.

### Fixed

- **A change made in place to a table or a structure field is kept.**
  `this.rows.push( row )`, `this.rows[0].done = true`, a row found with
  `find( )` and changed, `this.order.lines = [ … ]`: every read of a field
  handed out a fresh copy, so such a change went to an object nobody read
  again and was lost without an error - only an assignment to the field
  itself, `this.rows = [ … ]`, was written. A field is read once per
  `main( )` now, the same object answers every later read, and what changed
  is written when `main( )` returns. abap2UI5/protocol's conformance app
  for the windowed table relies on it.

### Added

- The client's methods abap2UI5 1.151.0 adds: `check_on_nav_back( )` and
  `get_nav_tag( )` with `nav_app_call({ app, tag })`, `check_nav_pending( )`,
  `get_start_param( name )`, `timer_set({ event, delay_ms, no_busy })` and
  `timer_stop( )`, and `keep_messages` on `nav_app_call( )` and
  `nav_app_leave( )`.
- `abap2js` translates a table expression by index, `itab[ n ]` and
  `itab[ n ]-component` - the row counted from 1, so `itab[ 1 ]` is
  `itab[0]`. A row by key (`itab[ id = 1 ]`) stays refused.
- The CDS draft store implements `prune_chain( )` and `touch( )`, the two
  methods abap2UI5 1.151.0 adds to `z2ui5_if_ui5_draft_store`, following the
  shipped store step for step: a chain of drafts is pruned to the two the
  user exit's `draft_keep_per_chain` keeps by default, so `cap2ui5.Drafts`
  no longer grows by one row per click until the expiry.

### Removed

- `cds.requires.cap2ui5.accelerate`. The runtime's `accelerate( )` installs
  nothing since `@abaplint/runtime` 2.13.96 is linear on large tables
  itself, so there is nothing left to switch off; a project that still sets
  the option is not refused, the setting is ignored.

## [0.7.0] - 2026-11-19

### Added

- `t.ref( target )`: a field `TYPE REF TO data`, pointing to data of the
  type `target` gives - `mr_tab = t.ref(t.table({ id: 0, text: "" }))`,
  `t.ref("start")` with an initial value. The constructor creates the data
  (`CREATE DATA`); inside `main( )` the field reads and writes as the data
  it points to, `mr_tab->*`. It is bound dereferenced, as ABAP's
  `_bind( mr_tab->* )`: `client._bind("mr_tab->*")` answers `{/MR_TAB/*}`,
  and `client.window_bind_tab({ val: "mr_tab->*" })` and
  `client.window_get_row({ val: "mr_tab->*", row })` take it like a table
  field. The browser's edits come back at the `*` node -
  `{ "MR_TAB": { "*": { "__delta": { … } } } }` for a cell (abap2UI5
  #3026), the value whole otherwise - and the framework applies them; the
  draft keeps the data through the framework's S-RTTI. A reference bound
  without `->*`, a component of the data behind one (`mr_tab-id`), a
  `->*` of a field that is no `t.ref( )` and a reference to a reference
  are refused. abap2UI5/protocol's conformance app `Z2UI5_CL_CONF_REF`
  needs it (open question 14 of the protocol).

## [0.6.0] - 2026-11-16

### Added

- `client.window_bind_tab( { val, window, t_sort, t_filter } )` and
  `client.window_get_row( { val, row } )` - abap2UI5's windowed table, which
  comes with `@abap2ui5/node-runtime` 1.149.0, the runtime this version pins.
  A table bound with
  `window_bind_tab( )` goes to the browser `window` rows at a time, with
  `/__WINDOW/<path>/TOTAL`, `COUNT` and `SIZE` beside it; the list asks the
  framework for the next rows as it grows or scrolls - a roundtrip that does
  not run `main( )` - and sorts and filters on the server over all rows.
  `t_sort` and `t_filter` are arrays of objects under the components' names
  (`{ path, descending }`, `{ group, path, operator, value1, value2 }`); an
  unknown component, a `path` that is no column of the table and a value of
  the wrong kind are refused. `window_get_row( )` answers inside a
  synchronous `main( )`, for the order the roundtrip started with; after a
  `window_bind_tab( )` with another sort or filter in the same `main( )` it
  is refused. `t_filter` and a filter the list binding sets - a column
  filter, a `cs_event.binding_call` filter - are ANDed, the sort is the last
  one set, and the order survives the next window: the framework's, as of
  1.149.0. On an older runtime (1.148.0, by an `overrides`) the client does
  not have the two methods, and a call throws: `client.window_bind_tab( ):
  z2ui5_if_client has no window_bind_tab in the abap2UI5 runtime this project
  runs on (@abap2ui5/node-runtime 1.148.0) - it came with a later release`.
  `abap2js` translates both, the table by its name as for `_bind( )`.
- `cds.requires.cap2ui5.timeout`: the milliseconds an app's async `main( )`
  may take, `60000` unless set, `0` or `false` for no limit; a value that is
  not a number of milliseconds fails the start. Roundtrips run one at a time
  per process, so a `main( )` that waited - a slow query, a remote call that
  never answered - held every other user's roundtrip, and one that never
  settled held the process for good. Past the limit the roundtrip is given up
  with `504 roundtrip timed out (<ref>)`, its draft is not written and the
  next roundtrip runs. A synchronous `main( )` and a transpiled ABAP app are
  not timed.
- `purgeDrafts( { hours } )`: deletes the expired drafts of every user and
  answers how many, for a project's own scheduled job. The framework deletes
  them when somebody opens an app, and only then. Without `hours`: the user
  exit's `draft_exp_time_in_hours`, else 4.
- A roundtrip that waited a second or more for its turn is logged as a
  warning, with the wait and how many were ahead of it - at most every ten
  seconds.

### Changed

- An async `main( )` that takes longer than a minute now fails its roundtrip
  (above). Raise `cds.requires.cap2ui5.timeout`, or set it to `0`, for an app
  that legitimately takes longer.
- It hosts `@abap2ui5/node-runtime` 1.149.0 (abap2UI5 1.149.0), transpiled
  by `@abaplint/transpiler` 2.14.33 for `@abaplint/runtime` 2.14.33 - 0.5.0
  hosted 1.147.0. The plugin needed no change for 1.149.0; a project that
  transpiles ABAP apps of its own beside the runtime has to use the same
  transpiler version. What abap2UI5 1.149.0 changes for an app is in its
  changelog: among it, the eight obsolete invisible custom controls
  (`z2ui5.cc.Timer`, `Focus`, `Scrolling`, `Title`, `LPTitle`, `Favicon`,
  `History`, `Info`) are gone from the frontend - a view that still names one
  fails to load; the frontend actions `cs_event.start_timer`, `set_focus`,
  `scroll_to`, `set_title`, `set_favicon` and `client.get( )` replace them.
  A draft a JavaScript app wrote on 1.148.0 is continued on 1.149.0 (measured
  with the example's `ZCL_JS_HELLO`).
- From 1.148.0 on (transpiled for `@abaplint/runtime` 2.14.5): ASSIGN
  COMPONENT of a component whose name has a dash, `rescale( )` and CREATE DATA ... TYPE (name) with a lower-case
  type name work in the runtime. The package's main entry is split
  (`srv/host.mjs` is `srv/hostcore.mjs` bound to `output/`, and claims the
  output it loads); the plugin boots through `output/init.mjs` as before and
  needed no change. The package's new bin `abap2ui5-transpile` is not used
  by the plugin.

### Fixed

- The README's "Behind the approuter" still described the runtime of 0.1.0:
  it named 1.145.0 as the pinned runtime and told a project to set
  `"csrfProtection": false`. The frontend fetches the approuter's
  X-CSRF-Token itself since the runtime of 0.4.0 (1.146.0), so the generated
  route works as it is.

## [0.5.0] - 2026-10-14

### Added

- An MCP endpoint for AI agents, off unless `cds.requires.cap2ui5.agent` is
  `true` or `{ path, apps, confirm, forbidden }`: JSON-RPC over Streamable
  HTTP at `/rest/root/z2ui5/mcp`, with the tools `app_list`, `app_start`,
  `app_describe` and `app_act` answering abap2UI5's agent snapshot v1 - the
  MCP server's own code, vendored unchanged in `lib/agent/vendor/`. An app
  opts in with defineApp( )'s new option `agent` (`true`, `false`, or
  `{ events: { SAVE: "confirm", "DELETE*": "forbidden" }, description }`), a
  transpiled ABAP app through `agent.apps`. Agents never fire a `confirm` or
  `forbidden` event; a `confirm` refusal answers a link that opens the screen
  for a human, restored from the draft for the same user. A tool call runs
  the roundtrip in process as the CAP user who called, behind the same roles
  as the route; anonymous callers are refused even where `roles` lets them
  into the UI. A session the server lost in a restart is restored from its
  draft. A `SelectDialog` / `TableSelectDialog` is a table of the snapshot
  and `app_act` with `row` on its `confirm` picks that row as a click does;
  the items of a `MessagePopover` / `MessageView` are messages.
- `cap2ui5.AgentLog`: one row per agent tool call - user, tool, app, session,
  event, outcome - but never the values an agent entered. Like
  `cap2ui5.Drafts` it is part of the model, so the next `cds deploy` creates
  the table, whether the endpoint is on or not.
- Retention for `cap2ui5.AgentLog`: `cds.requires.cap2ui5.agent.retention`
  days, 90 unless set, `0` or `false` to keep every row; a value that is not
  a number of days fails the start. The endpoint deletes the older rows on
  the way of an agent call, at most once an hour per process and tenant, as
  the draft store expires drafts on an app start. `purgeAgentLog( { days } )`
  runs the same `DELETE` from a project's own scheduled job.

### Changed

- It hosts `@abap2ui5/node-runtime` 1.147.0 (abap2UI5 1.147.0): a bound table
  of flat rows written to JSON directly, the draft kept as a digest, the
  developer tools as a bundle of their own, the request URL in a 500 body
  stripped to the characters a URL is made of, and the two embedded-page
  switches `ownsHash` / `ownsPage`. The package's `output/` is a folder per
  origin from this release on (`@abaplint/transpiler` 2.14): the plugin finds
  the express adapter under `output/express-icf-shim/` there and under the
  flat `output/` of 1.146.0 and older, so an `overrides` to an older runtime
  still boots. A host that imports a module of `output/` by its own path has
  to follow the layout (abap2UI5's release notes name the mapping).
- The agent endpoint vendors abap2UI5/mcp-server a4d9f07: the agent client
  follows the protocol's frontend rules (PROTOCOL check, sap-contextid, one
  roundtrip at a time per session, popups closed when the app changes, the
  error body verbatim). The in-process transport answers the client's HEAD
  token fetch with an empty 200 - the handler never asks for a CSRF token.

- `package.json` names the author (cap2UI5), as npm and the Best of CAP
  listing show it.
- `null` and `undefined` written to a field clear it - `this.name = null` is
  `CLEAR name` - as `{ }` and `[ ]` already cleared a structure and a table.
  A scalar field threw V8's "Cannot read properties of null (reading
  'get')", naming no field.
- A value a field cannot take is refused with the field's name and what the
  field takes: `this.count = "many"` says `this.count cannot take "many" -
  it is an ABAP Integer field (cx_sy_conversion_no_number)`, a component
  `this.rows[1].id`. A string assigned to a table, which appended one
  initial row per character, and a text assigned to a structure, which
  cleared it, are refused too. A refused write leaves the field as it was.
- `t.date( )` and `t.time( )` take what a CAP project has in hand: the
  `YYYY-MM-DD` of a `cds.Date` and the start of a `cds.DateTime` or
  `cds.Timestamp`, the `HH:MM:SS` of a `cds.Time` - besides `YYYYMMDD` and
  `HHMMSS`, which is what they store and read as. Anything else, a
  JavaScript `Date` included, is refused naming the formats: an ABAP D kept
  the first eight characters of `"2026-01-02"` - `"2026-01-"` - without a
  word.
- `client.get_event_arg( v )` answers every argument the event carried, and
  `""` past the last one, as the ABAP method does. The first eight were
  fetched up front, one framework call each, and a ninth was refused.

### Fixed

- A transpiled ABAP app that calls `set_session_stateful( )` no longer answers
  other users. The framework keeps a stateful app's handler in class-data - one
  per roll area on an SAP system, one per process here - and took it for every
  later request of every user; the ICF cookie transform failed first with a
  500 that left it in place all the same. Stateful sessions are kept per CAP
  user now (`lib/sessions.js`, the layer of @abap2ui5/node-runtime's
  `withSession( )`): a session id the plugin issues travels as `sap-contextid`
  (a header when the request asks for it, else an HttpOnly cookie), only that
  user's requests naming it get the session, and `set_session_stateful(
  abap_false )`, the terminate ping and 30 idle minutes end it. Sessions live
  in the process. JS apps still cannot go stateful.

- Roundtrips run one at a time per process. The transpiled framework keeps
  per-request state in statics (the shim's server entity, `sy`, the open
  transaction, the handler's class-data) and the CDS draft store really
  awaits, so a second request could run inside the first and share it. The
  same queue as the node runtime's `exclusive( )` (abap2UI5/abap2UI5 #2844);
  a failed roundtrip never blocks the next one.

- `abap2js`: a class with `CLASS-METHODS` is refused as such. abaplint files
  `CLASS-METHODS` under the statement `METHODS` has, so a static method was
  read as an instance method; and a generic parameter type - `TYPE ANY
  TABLE`, `TYPE STANDARD TABLE` without `OF` - crashed the type reader with
  "please report it". Four of abap2UI5's seventeen popup classes did.
- `cds.requires.cap2ui5.routes` set to an empty list is refused at the
  start, naming the setting; it failed with a TypeError from the start
  page's list of apps.
- The roundtrip route reads the body of a POST without a `Content-Type`
  header. It was dropped unread - `express.raw( )` parses only what a
  `Content-Type` names - and the framework answered the empty roundtrip
  with its start page.
- The 500 the plugin answers when an app throws no longer reflects request
  data: its reference is the correlation id, which CAP takes from the
  request's `x-correlation-id` header, and it is now stripped to letters,
  digits and `. _ : -` (at most 128) - a UUID passes unchanged. The body
  also carries `X-Content-Type-Options: nosniff`, as the framework's error
  bodies do. abap2UI5/protocol, open question 3: a backend must not reflect
  request data it did not validate into an error body. The framework's own
  error bodies are fixed in abap2UI5 core and arrive with the runtime.

## [0.4.0] - 2026-09-30

### Security

- The documentation writes the command as `npx --no-install cap2ui5 abap2js`,
  which runs the project's own `cap2ui5` or fails. The unscoped package name
  `cap2ui5` has not been this package's since 0.3.0, and a plain
  `npx cap2ui5` where the plugin is not installed - outside the project,
  before `npm add` - downloads and runs whatever npm has under it.
- **Only a field the app binds is part of the model.** Every field used to
  be bound before `main( )` - to learn its path - so every field was sent to
  the browser, and the browser could overwrite every field: a MODEL with
  `PRICE: 0, IS_ADMIN: true` for fields no view shows was taken as if a
  control had sent it. Now a field is sent and written back once the app
  binds it (`_bind( )`, `_bind_edit( )`, `_bind_path( )`, a component or a
  cell), and stays bound, as the framework does for an ABAP app. Every field
  is still kept in the draft. An app that read an unbound field in the
  browser - or a test that read it off the wire - binds it now.
- `abap2js`: an ABAP comment containing CR, U+2028 or U+2029 ended the
  JavaScript `//` comment early, and the rest of it ran as code when the
  module loaded. Those characters are now neutralised in comments, and
  escaped in string literals and template texts.

### Added

- The route gzips what it answers where the browser accepts gzip - what
  abap2UI5's HTTP handler asks the ICF for on an ABAP system
  (`SET_COMPRESSION`), and the express shim it runs behind here had no
  method for. The page, which carries the whole UI5 frontend, goes out as
  83 kB instead of 358 kB, and a roundtrip of a 2000-row table as 21 kB
  instead of 181 kB. A compressed page is tagged with the `-gzip` suffix the
  framework's conditional GET accepts, so a reload is still answered with a
  304 - which carries that tag and the `Vary` too, as the 200 does. gzip
  only, from 1 kB, never where a `Content-Encoding` is set already;
  `cds.requires.cap2ui5.compression: false` switches it off, for a proxy in
  front that compresses anyway.
- The runtime's accelerations: where the installed `@abap2ui5/node-runtime`
  has `accelerate( )` - 1.146.0, which this version pins - the plugin calls
  it once after booting the runtime, and the log says "runtime accelerations active".
  It replaces the two places in `@abaplint/runtime` that made an app with one
  table of n rows cost time in n² - a LOOP ... WHERE over a sorted primary
  key, and CP. Measured with 1.146.0's function, 2000 rows: the
  app start from 19.6 s to 1.6 s, an edited cell from 43.5 s to 2.9 s. On
  1.145.0, which has none, nothing changes and nothing is logged above
  debug. `cds.requires.cap2ui5.accelerate: false` leaves them off.
- A Performance section in the README: what a table of n rows costs, with
  and without the runtime's accelerations, why Node 24 is recommended (or
  `--experimental-async-context-frame` on Node 22), what `NODE_COMPILE_CACHE`
  saves `cds watch`, and the compression.

### Changed

- It hosts `@abap2ui5/node-runtime` 1.146.0.
- A camelCase field - `isAdmin = false` - is refused by `defineApp( )`,
  naming the snake_case it wants (`is_admin`). The runtime reads an attribute
  by its lower-case name, so such a field made every roundtrip of the app
  fail with a 500 BINDING_ERROR, bound or not. Components of a structure may
  still be camelCase.
- A `#private` member used in `main( )` or a method it calls is refused with
  what to write instead. It threw V8's bare "Cannot read private member"
  TypeError, and a `#field` was never kept in the draft.
- `defineApp( )` refuses a name the runtime already has a class of - the
  framework's, one of its apps, the plugin's own. `defineApp("Z2UI5_CL_UTIL")`
  replaced the framework's utility class and broke every roundtrip. A name
  `defineApp( )` registered before may still be registered again.
- The startup log lists the project's own apps one by one and the apps a
  package brings in one line per package - how many, and where to find them
  (CAP's start page, which lists every app). With `@cap2ui5/samples`
  installed it printed 71 lines of addresses around the project's own.
- `@abaplint/core`, the ABAP parser `cap2ui5 abap2js` reads with, is an
  optional peer dependency instead of a dependency: 8.3 MB that only
  translating needs, installed with every project that serves apps. A
  project that translates adds it - `npm add -D @abaplint/core` - and the
  command and `abap2js( )` say so where it is missing, and name the version
  to install where the project has one of another major (0.1.0 made every
  translation fail with `reg.getFirstObject is not a function`).
- The draft store's `count_entries( )` and `count_entries_total( )` - the two
  numbers the framework's start page shows - are counted by the database, as
  the shipped store's `SELECT COUNT( * )` counts, instead of loading the id
  of every draft into Node to take the length of the list.
- `abap2js` refuses what it cannot translate exactly: `/=`, comparing
  structures or tables, SORTED and HASHED tables, a TYPE p or f in `&&`, a
  number into a TYPE c, rounding into a TYPE p or an integer, `DATA( )` of
  arithmetic on a TYPE p - and a move or `CONV string( )` of it into a
  string -, `CONV string( )` of a TYPE f, a date or a time moved into a
  number, a number in a WHEN of a CASE on a text, and CONTINUE outside a
  loop.

### Fixed

- `t.float( )` and a fractional field (`ratio = 0.5`) read as numbers. They
  read as open-abap's external format, `"5,0000000000000000E-01"`, so
  `ratio * 2` was `NaN`.
- `t.char(n)` reads without its padding (`"ab"`, not `"ab   "`).
- `t.bool( )` reads as a boolean and takes one; it read `" "` - truthy - or
  `"X"`, and `this.flag = true` threw `value.get is not a function`.
- A field cleared to its initial value stays cleared: `name = "Alice"` set to
  `""`, `count = 5` set to `0`, `flag = true` set to `false` came back as the
  initializer on the next roundtrip. The initializer is applied once, when the
  app is created, not on every draft restore. A table row that leaves a
  column out has it initial, not the value the declaring row gave it.
- `this.constructor`, `` `${this}` ``, `this.hasOwnProperty( )` in `main( )`
  work - they threw `box.get is not a function` - and `client._bind("toString")`
  is refused as no field instead of answering the function's source.
- A placeholder from an earlier roundtrip - `_event( )` kept in a field and
  embedded later - is refused. It went to the browser as
  `press="z2ui5evt_…"`, a button that did nothing.
- `defineExit( )`: a table of `cfg` changed in place -
  `cfg.t_security_header.push( … )`, an entry's `v` changed - reaches the
  framework. The hook got a shallow copy, so the change also changed what it
  was compared against, and it was dropped without a word.
- `defineExit( )` called through a second, nested copy of the plugin - an
  app package whose peer range the project's plugin did not satisfy - is
  installed; it was ignored silently. A second copy of the plugin is named
  in the log, with how to find the package that brought it.
- `abap2js`: `NOT a = b` (also `AND NOT`, `WHERE NOT`) lost its NOT.
- `abap2js`: `a += 1` and `a -= b` were translated as `a = 1` and `a = b`.
- `abap2js`: a local structure shared the module constant of its TYPES, one
  level down, so a write leaked into every later request, anybody's.
  `DATA(c) = s`, APPEND and INSERT shared the object. Structures and tables
  stored in locals, rows and components are now copied all the way down, and
  components a local `VALUE #( )` leaves out are initial - also in a
  `VALUE #( )` handed to a method of the class, where copying the parameter
  threw on a table the `VALUE #( )` did not name.
- `abap2js`: an empty WHEN ran into the next WHEN, one with a comment
  behind it included; `DO lines( t ) TIMES` re-read its count on every
  iteration; EXIT outside a loop became a `break;` that kept the server
  from starting (it now leaves the method).
- `abap2js`: values are converted as ABAP converts them: abap_bool and
  numbers in `&&`, text in arithmetic, `'X'` against abap_bool in CASE, WHERE
  and SWITCH, a text compared with a number - in IF, WHERE and WHEN -,
  literals into numeric types, `DATA … VALUE` of TYPE p/c/n/d/t/f keeping
  its type, `|{ packed }|` with its decimals, local TYPE c/n cut and padded,
  a text moved into a TYPE f, APPEND INITIAL LINE. Arithmetic with a TYPE f
  in it is a TYPE f, as in ABAP, also where a TYPE p takes part:
  `p = p + f` was stored unrounded.
- `abap2js`: text after a closing parenthesis, as in `COND #( … ) && x`, was
  dropped.
- `abap2js`: `?=` and any other statement that crashed the translator now
  give an `Abap2jsError` with file, row and column.

## [0.3.1] - 2026-09-29

`cds add cap2ui5` writes a first app that starts in the ES module project
`cds init --nodejs` creates. Still `^0.3.0`, so `@cap2ui5/samples` 0.1.0 keeps
installing beside it.

### Added

- `client.view_display({ val, transition, transition_back })` and
  `cs_transition` - abap2UI5's page transitions - where the runtime has them:
  the abap2UI5 releases after 1.145.0. The runtime this version pins, 1.145.0,
  has neither.

### Changed

- The constant groups are read from the runtime, which groups there are
  included: a group upstream adds is on the client and on `z2ui5_if_client`
  without a change here. A fixed list of four was what failed the suite
  against abap2UI5's main when upstream added `cs_transition`.
- A parameter the runtime in use does not declare is refused, naming the
  runtime, instead of being dropped unseen by the transpiled method.

### Fixed

- `cds add cap2ui5` writes its first app in the project's module format: an
  ES module (`import`) where the package.json nearest to the apps directory
  says `"type": "module"` - what `cds init --nodejs` writes - and CommonJS
  otherwise, as `npx cap2ui5 abap2js` already decided it. It always wrote
  `require( )`, which fails the start of an ES module project.

## [0.3.0] - 2026-09-29

The plugin is `@cap2ui5/cds-plugin` now, published by the npm organisation
`cap2ui5` next to `@cap2ui5/samples`: abap2UI5's samples as a package a
project adds, which needs this version. It is the first version on npm since
0.1.0 - 0.2.0 was tagged, but its release had no Trusted Publisher to publish
with and never reached the registry, so its changes come with this one.

### Added

- **`npx cap2ui5 abap2js`: an abap2UI5 app class, translated into a cap2UI5
  app, line for line.** `abap2js(source, options)` in code. The client and
  the view builder being abap2UI5's own is what makes a translation that keeps
  every line possible; what the translation does not know - a field-symbol,
  `SELECT`, a `sy-` field - it refuses with file, row and column instead of
  guessing. Measured on abap2UI5's samples: the 69 its first tier covers
  behave as their transpiled ABAP originals on every roundtrip compared (view,
  model, actions). Its parser, `@abaplint/core`, is a dependency now and is
  loaded only when a translation runs.
- `t.numc(n)`, `t.date()`, `t.time()` - ABAP's N, D and T as fields, read and
  written as strings.
- **Apps from a package.** A dependency whose `package.json` says
  `"cap2ui5": { "apps": "srv/apps" }` brings its apps: they are served beside
  the project's own, and the package is found as CAP finds its plugins -
  `dependencies`, and `devDependencies` outside production. An app of a name
  the project has already stays the project's, with a warning; a directory
  outside the package, or missing from it, is skipped with one.

### Changed

- **The package is `@cap2ui5/cds-plugin`.** A project installs it with
  `npm add @cap2ui5/cds-plugin`, and an app module requires or imports
  `@cap2ui5/cds-plugin`, which is also what abap2js writes. What a project
  configures keeps its name: `cds.requires.cap2ui5`, `cds add cap2ui5`, the
  command `npx cap2ui5 abap2js`, the table `cap2ui5.Drafts` and the log
  `cap2ui5`. The unscoped package `cap2ui5` is withdrawn from npm.
- `scripts/assemble-runtime.sh` also copies the runtime's `downport/` - the
  ABAP its output was transpiled from, where abap2js reads the client's types.

## [0.2.0] - 2026-09-28

The client an app's `main( )` receives is abap2UI5's `z2ui5_if_client` by its
own names, and the view builder is `z2ui5_cl_ui5_view_builder`, called as ABAP
calls it - an ABAP app ports line by line. The plugin also follows the
conventions of the plugins at
[cap.cloud.sap/docs/plugins](https://cap.cloud.sap/docs/plugins/) wherever
0.1.0 deviated from them.

### Changed

- **The client an app's `main( )` receives is abap2UI5's `z2ui5_if_client`,
  by its own names.** `client->check_app_prev_stack( )` is
  `client.check_app_prev_stack()`: every method of the interface under its
  name, a method's preferred parameter as its one positional argument, the
  parameters by name as one object with the ABAP names -
  `client._event({ val: "GO", t_arg: ["x"] })` - and the constants as
  `client.cs_event.set_title`. So an ABAP app ports line by line, and
  abap2UI5's documentation of a method is the documentation of the JavaScript
  one. The names of 0.1.0 throw an error naming the method that replaces each:

  | 0.1.0 | now |
  |---|---|
  | `c.isFirstRun`, `c.isDisplay`, `c.canGoBack` | `client.check_on_init()`, `client.check_on_navigated()`, `client.check_app_prev_stack()` |
  | `c.eventName`, `c.eventArg(i)`, `c.prevApp` | `client.get_event()` or `client.check_on_event(name)`, `client.get_event_arg(i)`, `client.get_app_prev()` |
  | `c.bind(field)` | `client._bind(field)` |
  | `c.event(name, args)` | `client._event({ val: name, t_arg: args })` - one positional argument is `val` alone |
  | `c.view(xml)` | `client.view_display(xml)` |
  | `c.popup(xml)`, `c.popupClose()` | `client.popup_display(xml)`, `client.popup_destroy()` |
  | `c.nest(into, xml, { insert, clear })`, `c.nestClose()` | `client.nest_view_display({ val, id, method_insert, method_destroy })`, `client.nest_view_destroy()` |
  | `c.messageBox(text)`, `c.messageToast(text)` | `client.message_box_display(text)`, `client.message_toast_display(text)` |
  | `c.navTo(app)`, `c.navBack({ event, data })` | `client.nav_app_call(app)`, `client.nav_app_leave({ event, r_data })` |
- `nest_view_display( )` takes its parameters as the ABAP method does:
  `method_insert` is not optional, and without `method_destroy` nothing is
  cleared first. `c.nest( )` defaulted both.
- **The configuration moved to `cds.requires.cap2ui5`, and `requires` is now
  `roles`.** That is where SAP's own plugins keep their settings.
  `cds.cap2ui5` is still read and logs a deprecation warning.
- An authenticated user without the route's role gets **403** in CAP's error
  format. 0.1.0 answered 401 with a new login challenge. A list of roles now
  lets in anybody with one of them, as with `@requires`; `any` lets everybody
  in.
- Logging goes through `cds.log('cap2ui5')`. In production that means one
  JSON record per line, with the request's correlation id.
- The apps load in CAP's `served` phase, after the model, and the server
  listens only once they have loaded. A runtime or app module that fails to
  load fails the start.
- The largest roundtrip body follows `cds.server.body_parser.limit`.
  `cds.requires.cap2ui5.body_parser.limit` overrides it; the default is
  `10mb`, as before. A larger body gets 413 in CAP's error format.
- Requires Node.js 22 or later (`engines`), as the runtime and
  `@sap/cds` 10 already did.
- `express` is declared with CAP's own range, `^4.22.1 || ^5`.
- The runtime resolves as the plugin's own dependency, at the pinned version.
  Use npm `overrides` to load another version.
- `client.nav_app_leave({ r_data })` hands the data over typed - a
  structure, a table, a scalar - instead of as a JSON string. An ABAP caller
  can `ASSIGN` it; a JavaScript caller reads it as `client.get().r_event_data`,
  object keys lowercase, as ABAP names components.

### Added

- **`z2ui5_cl_ui5_view_builder`**: abap2UI5's view builder for JavaScript
  apps, under its own name and with its methods called as the client's are -
  `.ele({ n: "View", ns: "mvc" })`, `.a({ n: "title", v: "…" })`,
  `.tag("Input")`, `client.view_display(view.stringify())`. The chain is
  rendered by the upstream class in the runtime, so its XML and escaping are
  those of an ABAP app. `view_display( )`, `popup_display( )`,
  `popover_display( )` and the nested views take a builder or its
  `stringify( )` as well as XML text. Also exported as `ViewBuilder`.
- `z2ui5_if_client`: the interface's constants, as an ABAP app reads them -
  `z2ui5_if_client.cs_event.set_title`.
- `cds.requires.cap2ui5: false` switches the plugin off: no route, and no
  table in the model.
- The client covers `z2ui5_if_client` - every method of it, which
  `nav.test.mjs` holds it to; measured against the 129 apps of abap2UI5's
  samples, 0.1.0 covered what 39 of them use:
  - handlers: `_event_nav_app_leave( )` (a Page's back button with no branch
    in `main( )`), `follow_up_action( )` in both of its forms - in a view
    attribute a front-end action that runs in the browser, called on its own
    one that runs when the answer lands - and `_event( )` with `t_arg`, `arg`
    and `s_ctrl`, `ty_s_event_control`'s options by component name. A
    `cs_event` or `cs_view` value the runtime does not have is refused with
    the list.
  - `popover_display( )` / `popover_destroy( )`, `nest2_view_display( )` /
    `nest2_view_destroy( )`, `view_destroy( )`.
  - `message_box_display( )` and `message_toast_display( )` with their
    parameters. A message box's text may be data - an object, an array - laid
    out as for an ABAP structure or table.
  - `_bind( )` with `path`, `tab` and `tab_index` for one cell of a table,
    `omit_initial`, `omit_initial_paths`, `json` and `switch_default_model`,
    and a component of a structure by its ABAP name, `"s_order-customer"`.
  - `get( )` as plain values, `app_state_get_href( )`, and `get_app( id )`,
    whose answer takes field writes and goes to `nav_app_leave( )` - as
    abap2UI5's sample 025 uses it.
  - `nav_app_call( app, fields )` presets a defineApp app's fields before it
    runs; `hash_set( )`, `hash_replace( )`, `app_state_set_active( )`.
  - The interface's obsolete methods behave as there: the `*_model_update( )`
    do nothing, `_bind_edit( )` is `_bind( )` and `_event_client( )` the wired
    `follow_up_action( )`. `set_session_stateful( )` is not supported and
    throws.
- A helper method reaches the client as in an ABAP app: `this.client = client`
  in `main( )`, without declaring it as a field.
- TypeScript declarations (`index.d.ts`).
- `cds add cap2ui5` creates a first app in `srv/apps/`.
- In development, CAP's start page lists the apps under "Web Applications".
- Tested on `@sap/cds` 9 and 10, and on Node.js 22 and 24.

### Fixed

- An app module that reads the model while it loads, such as
  `cds.entities(...)` at its top, used to fail to load.
- A method that `main( )` calls reads the app's fields as plain values, as
  `main( )` does. It used to read the framework's ABAP boxes, and a write in
  it replaced the field's box, so the next render could not bind the field.
- Rows in a field initializer are the field's initial value: `rows = [{ … }]`,
  a table inside a structure, a table inside `t.struct({ … })`. They used to
  be dropped - the table was typed from its first row and then built empty.
- Assigning an object to a structure field replaces the structure:
  `this.s_result = {}` clears it, as `s_result = VALUE #( )` does, and a
  component the object leaves out is initial afterwards. The components it
  left out used to keep their old values.

## [0.1.0] - 2026-09-27

The first release: abap2UI5 as a CAP plugin.
- It hosts `@abap2ui5/node-runtime` 1.145.0.
- The drafts live in the CDS entity `cap2ui5.Drafts`.
- Apps are plain JavaScript classes (`defineApp`).
- The user exit is available as `defineExit`.

[Unreleased]: https://github.com/cap2UI5/cap2UI5/compare/v0.7.0...HEAD
[0.7.0]: https://www.npmjs.com/package/@cap2ui5/cds-plugin/v/0.7.0
[0.6.0]: https://www.npmjs.com/package/@cap2ui5/cds-plugin/v/0.6.0
[0.5.0]: https://www.npmjs.com/package/@cap2ui5/cds-plugin/v/0.5.0
[0.4.0]: https://www.npmjs.com/package/@cap2ui5/cds-plugin/v/0.4.0
[0.3.1]: https://www.npmjs.com/package/@cap2ui5/cds-plugin/v/0.3.1
[0.3.0]: https://www.npmjs.com/package/@cap2ui5/cds-plugin/v/0.3.0
[0.2.0]: https://github.com/cap2UI5/cap2UI5/tree/v0.2.0
[0.1.0]: https://github.com/cap2UI5/cap2UI5/pull/77
