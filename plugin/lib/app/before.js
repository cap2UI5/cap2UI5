// What main( ) may ask that the framework can only answer asynchronously,
// asked BEFORE main( ) runs: main( ) is synchronous, and a query has to
// answer inline. What the app calls (a command) is recorded instead and made
// after it - lib/app/flush.js. This list is closed: a query that cannot be
// answered up front without a side effect - get_app( id ),
// app_state_get_href( ) - is asynchronous instead (AGENTS.md, "The client").
const { S, readState } = require("./types");

/** @param c the transpiled z2ui5_if_client of this roundtrip
 *  @returns the answers the client hands out during main( ) */
const MAX_START_PARAMS = 64;

async function before(c) {
  // ---- resolve the queries that CAN be resolved up front ---------------
  //
  // The two lifecycle predicates are NOT interchangeable, and the wrong one
  // is the framework's most common app bug (z2ui5_if_client's own ABAP Doc
  // says so):
  //
  //   check_on_init( )      - the first roundtrip of THIS app INSTANCE and
  //                           only that one. Seed state here.
  //   check_on_navigated( ) - true on the first roundtrip AND every time the
  //                           app gets the screen back: a called app leaving,
  //                           a value help closing, a bookmark restored.
  //                           RENDER here.
  //
  // check_on_init( ) implies check_on_navigated( ), so
  // `if (client.check_on_navigated()) client.view_display(…)` is the whole
  // display condition. An app that renders only on check_on_init( ) works
  // perfectly until something navigates back into it, and then leaves the
  // previous screen standing with no error at all.
  const truthy = async (p) => abap.compare.initial(await p) === false;
  const onInit = await truthy(c.z2ui5_if_client$check_on_init({ result: 1 }));
  const onNavigated = await truthy(c.z2ui5_if_client$check_on_navigated({ result: 1 }));
  const prevStack = await truthy(c.z2ui5_if_client$check_app_prev_stack({ result: 1 }));
  // the roundtrip an app gets the screen BACK on from one it called, and
  // the tag it gave that call - abap2UI5 1.151.0
  const onNavBack = await truthy(c.z2ui5_if_client$check_on_nav_back({ result: 1 }));
  const navTag = String((await c.z2ui5_if_client$get_nav_tag({ result: 1 })).get());
  // client->get( ): everything the frontend sent with this roundtrip. The
  // event name is read from it here; the rest is converted only if the app
  // asks for client.get( ), since most roundtrips never do.
  const got = await c.z2ui5_if_client$get({ result: 1 });
  const eventName = String(got.get().event.get()).trim();
  // get_start_param( name ) answers inside a synchronous main( ), and the
  // framework's method is async. Its three sources are all in get( ): the
  // URL query, the launchpad's startupParameters and the intent's query
  // in the hash - so every name they carry is asked HERE, of the
  // framework's own method. Which of them wins, and how a value is
  // decoded, stays the framework's; only the names are gathered, loosely
  // (a name too many costs one call and answers ""). The framework reads
  // the whole query again for every name, inside the turn and before the
  // timeout applies: so only the first MAX_START_PARAMS names are asked - a
  // query of thousands would hold every user's roundtrip for minutes.
  const startParams = new Map();
  {
    const { s_config, t_comp_params } = got.get();
    const decoded = (text) => { try { return decodeURIComponent(text); } catch { return text; } };
    const sources = [s_config?.get().search, s_config?.get().hash].map((v) => String(v?.get() ?? ""));
    const names = new Set((t_comp_params?.array() ?? []).map((row) => String(row.get().n.get())));
    for (const text of sources.flatMap((v) => [v, decoded(v)])) {
      for (const [, name] of text.matchAll(/[?&]([^=&#?]+)=/g)) names.add(decoded(name));
    }
    for (const name of names) {
      const key = name.trim().toLowerCase();
      if (!key || startParams.has(key)) continue;
      if (startParams.size >= MAX_START_PARAMS) break;
      startParams.set(key, String((await c.z2ui5_if_client$get_start_param({ name: S(key), result: 1 })).get()));
    }
  }
  // The event's arguments, all of them: get( ) carries the table that
  // get_event_arg( v ) reads row v of, so there is nothing to ask the
  // framework for one at a time, and no limit the ABAP method does not have.
  const eventArgs = got.get().t_event_arg.array().map((a) => String(a.get()));
  // The instance on the other side of the last navigation: inside a called
  // app the caller, and back in the caller after nav_app_leave( ) the app
  // that just returned. Unwrapped to plain values when it is a defineApp
  // app; handed over as the raw instance when it is an ABAP one, which the
  // app can still read.
  const prevRef = await c.z2ui5_if_client$get_app_prev({ result: 1 });
  const prevApp = readState(abap.compare.initial(prevRef) ? null : prevRef.get());
  return { onInit, onNavigated, prevStack, onNavBack, navTag, got, eventName, startParams, eventArgs, prevApp };
}

module.exports = { before, MAX_START_PARAMS };
