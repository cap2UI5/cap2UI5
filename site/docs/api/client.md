# API: `client` — `z2ui5_if_client`

[Compare sample 494 with its ABAP original](site:samples/?mode=both#494)

The single argument `main` receives. It is abap2UI5's `z2ui5_if_client`, by
its own method names: `client->check_app_prev_stack( )` is
`client.check_app_prev_stack()`. [abap2UI5's documentation](https://abap2ui5.github.io/docs/)
of a method is therefore the documentation of the JavaScript one; this page
lists them and says where JavaScript differs.

```js
defineApp("ZCL_X", class {
  main(client) { /* client is this page */ }
});
```

Two rules for every method:

- **Parameters.** A method's preferred parameter is its one positional
  argument; parameters by name are **one object** with the ABAP names.
  ``client->_event( val = `GO` t_arg = … )`` is
  `client._event({ val: "GO", t_arg: [ … ] })`. A second positional argument,
  or a name the method does not have, throws and lists the parameters.
- **Timing.** Most calls are synchronous. Use `async main(client)` for
  `await client.get_app(id)` and `await client.app_state_get_href()`.
  Commands are replayed in order after `main` returns.

::: info Which interface this is
The client is the `z2ui5_if_client` of the runtime release the plugin pins —
see [Versions](../guide/versions). What a runtime release changed in it is in
the [upgrade notes](../reference/configuration#upgrade-09).
:::

## Lifecycle and queries

| | |
|---|---|
| `client.check_on_init()` | `true` on the first roundtrip of **this app instance**, and only that one. Seed state here |
| `client.check_on_navigated()` | `true` on the first roundtrip **and** every time this app gets the screen back — a called app leaving, a value help closing, a bookmark restored. **Render here** |
| `client.check_on_event(val)` | whether this roundtrip answers the event `val`; without `val`, whether it answers any event |
| `client.check_app_prev_stack()` | `true` if there is an app to return to — for a Page's `showNavButton` |
| `client.check_on_nav_back()` | since 0.8.0. `true` on the one roundtrip on which this app gets the screen **back** from an app it called |
| `client.get_nav_tag()` | since 0.8.0. The `tag` this app gave its last `nav_app_call({ app, tag })`, on the roundtrip the called app comes back on |
| `client.check_nav_pending()` | since 0.8.0. Whether this `main( )` has already called `nav_app_call()` or `nav_app_leave()` |
| `client.get_start_param(name)` | since 0.8.0. One start parameter of the page, by name — the URL query, the launchpad's startupParameters or the intent's query; `""` when there is none |
| `client.get_event()` | the event this roundtrip answers; `""` on an app start |
| `client.get_event_arg(v)` | the *v*-th event argument, **1-based**, `1` by default, and `""` past the last one, as in ABAP. Up to 0.4.0 only the first 8 could be read |
| `client.get()` | what the frontend sent with this roundtrip, as plain values under the ABAP component names: `event`, the draft ids (`s_draft`), the browser location (`s_config`), device, focus and scroll information, and `r_event_data` — what a returning app handed over |
| `client.get_app_prev()` | the app on the other side of the last navigation — inside a called app its caller, back in the caller the app that just returned. A `defineApp` app as its fields' plain values, an ABAP app as the instance |
| `client.get_app()` | without an id, the running app itself |
| `await client.get_app(id)` | load another app by draft ID to read or update fields before navigation |
| `await client.app_state_get_href()` | the absolute link to this app's current state |

`check_on_init()` implies `check_on_navigated()`. See [App Lifecycle](../guide/lifecycle)
for why rendering only on `check_on_init()` produces a screen that silently
does not refresh.

## Binding

| | |
|---|---|
| `client._bind(name)` | the binding of a field for a view attribute: `{/NAME}`. Takes the field's **name**, since a JavaScript value cannot carry a reference. Throws, listing the known fields, if it is not one |
| `client._bind("s_order-customer")` | a component of a structure field, named as ABAP names it (`.` works too) |
| `client._bind({ val, path: true })` | the bare path `/NAME`, for a composed binding |
| `client._bind({ val: column, tab, tab_index })` | one cell of a table field; `tab_index` is the row, 1-based |
| `client._bind({ val, omit_initial, omit_initial_paths, json, switch_default_model })` | `_bind( )`'s options, as in ABAP |
| `client._bind_path(name)` | the same as `_bind({ val: name, path: true })` |
| `client._bind("mr_tab->*")` | since 0.7.0: the data behind a [`t.ref( )`](./app-interface#a-data-reference) field, bound dereferenced as ABAP's `_bind( mr_tab->* )` — it answers `{/MR_TAB/*}` |

```js
`<Input value="${client._bind("name")}"/>`
`<List items="{path: '${client._bind({ val: "rows", path: true })}', templateShareable: false}">`
`<Input value="${client._bind({ val: "title", tab: "rows", tab_index: 2 })}"/>`
```

A plain `_bind(name)` answers the binding itself. A component, a cell or an
option is registered by the framework after `main` returns, so it answers a
**placeholder** — embed it as it is, do not parse or compare it. See
[Data Binding](../guide/data-binding).

`_bind( )` is the one binding, and it is two-way. `_bind_edit( )`, which was
`_bind( )` under another name, left `z2ui5_if_client` with abap2UI5 `1.151.0`
and so left the client with plugin 0.8.0 — see
[Removed with 0.8.0](#removed-with-0-8-0).

## Events and front-end actions

| | |
|---|---|
| `client._event(val)` | the handler of an event, for a view attribute |
| `client._event({ val, t_arg, arg, s_ctrl })` | with arguments: `t_arg` come back as `get_event_arg(1..n)`, `arg` is one more behind them. `s_ctrl` is `ty_s_event_control` by component name: `check_prevent_default`, `prevent_default_expr`, `check_arg_literal`, `check_queue_last`, `check_no_busy` |
| `client._event_nav_app_leave()` | the handler that leaves this app — a Page's `navButtonPress`, with no branch in `main` |
| `client.follow_up_action({ val, t_arg, view })` | a front-end action: `val` a `cs_event` constant, `view` the `cs_view` slot its control ids are meant in. **Embedded** in a view attribute it is a handler that runs in the browser, no roundtrip; **called on its own** it runs when this roundtrip's answer lands |

```js
`<Button text="red" press="${client._event({ val: "TAKE", t_arg: ["red"] })}"/>`
`<Button text="Focus" press="${client.follow_up_action({
    val: z2ui5_if_client.cs_event.set_focus, t_arg: ["search"] })}"/>`

client.follow_up_action({ val: client.cs_event.set_title, t_arg: [this.title] });
```

What `_event()`, `_event_nav_app_leave()` and an embedded `follow_up_action()`
return is a placeholder, replaced by the wire after `main` — embed it, do not
parse or compare it. A `cs_event` or `cs_view` value the runtime does not have
is refused with the list. See [Events](../guide/events).

## Views, popups, popovers, nested views

A view is XML text, a [`z2ui5_cl_ui5_view_builder`](../guide/views) chain, or
what its `stringify()` answered.

| | |
|---|---|
| `client.view_display(val)` | render the main view. An `mvc:View` |
| `client.view_display({ val, transition, transition_back })` | … with a page transition — see [Transitions](#transitions) |
| `client.view_display({ val, switch_default_model_path, switch_default_model_anno_uri })` | `view_display( )`'s other two options, as in ABAP: an OData V2 service as the view's default model |
| `client.view_destroy()` | remove it |
| `client.popup_display(val)` | a dialog on top. A `core:FragmentDefinition` |
| `client.popup_destroy()` | close it |
| `client.popover_display({ xml, by_id })` | a popover anchored to the control whose id is `by_id` |
| `client.popover_destroy()` | close it |
| `client.nest_view_display({ val, id, method_insert, method_destroy })` | render a view **into** the control `id` of the main view, which stays as it is. `method_insert` (e.g. `addContent`) is required; `method_destroy` (e.g. `removeAllContent`) clears what was there first — without it, every call adds one more |
| `client.nest_view_destroy()` | clear the nested slot |
| `client.nest2_view_display({ … })`, `client.nest2_view_destroy()` | the second nested slot, with the same contract |

```js
client.nest_view_display({
  val: `<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m"><VBox>…</VBox></mvc:View>`,
  id: "slot",
  method_insert: "addContent",
  method_destroy: "removeAllContent",
});
```

See [Views](../guide/views) and [Popups](../guide/popups).

### Transitions

Since plugin 0.4.0 — the first whose runtime has them — `view_display( )` can
bring the new main view in with a page transition:

```js
if (client.check_on_navigated()) {
  client.view_display({ val: view, transition: client.cs_transition.slide });
}
```

| `client.cs_transition` | |
|---|---|
| `slide` | the new page comes in from the right |
| `base_slide` | the classic full-width slide. UI5 1.74 and newer; an older release plays `slide` |
| `fade` | the pages cross-fade |
| `flip` | the page turns over |
| `show` | no animation, but the old page stays up until the new one is built |

They are the names `sap.m.NavContainer.to( )` takes, and abap2UI5's rules
apply as they are:

- Without `transition` the view is swapped with no animation, as before.
- Pass it where the **screen** changes — the `check_on_navigated()` branch —
  not on every re-render.
- Going back, the page being left runs the transition it arrived with in
  reverse, whatever is passed.
- `transition_back: true` plays the change as a way **back**, for an app that
  steps back between its own screens — a wizard's Previous button. It is not
  needed after `nav_app_leave()` or the browser's Back button.

`cs_transition` is read from the runtime, like the other constants. On a
runtime from before transitions existed — the one plugin 0.3.x pins —
`client.cs_transition` is `undefined` and a `view_display( )` that sets
`transition` throws, naming the runtime, instead of silently doing nothing.

## Paging a large result {#paging}

A roundtrip carries the app's whole bound model, so a table field holds the
rows the screen shows, not the result. The app pages: it binds one page with
`_bind( )` and reads the next on an ordinary event — as a `SELECT` with an
offset and a limit.

```js
books  = t.table({ title: "", author: "" });   // one page
offset = 0;

async main(client) {
  if (client.check_on_navigated()) {
    client.view_display(`… <Table items="${client._bind("books")}"> …
      <Button text="Next" press="${client._event("NEXT")}"/> …`);
  } else if (client.check_on_event("NEXT")) {
    this.offset += 50;
    this.books = await SELECT.from(Books).orderBy("title", "ID").limit(50, this.offset);
  }
}
```

[`examples/bookshop/srv/apps/books.js`](https://github.com/cap2UI5/cap2UI5/blob/main/examples/bookshop/srv/apps/books.js)
is that in full: a search term kept on the server, a count, `Previous` and
`Next`, read through the service.

::: warning `window_bind_tab( )` is gone since 0.9.0
0.6.0 to 0.8.0 had abap2UI5's windowed table, `client.window_bind_tab( )` —
framework-driven in 0.6.0 and 0.7.0 (with `window_get_row( )`), app-driven in
0.8.0. abap2UI5 removed it after 1.152.0, and the client follows the
interface since plugin 0.9.0: a call fails as a call to any name the client
does not have. Page in the app, as above.
:::

## Messages

| | |
|---|---|
| `client.message_box_display(text)` | an information dialog with an OK button since 0.9.0. `text` may be data — an object, an array — laid out as for an ABAP structure or table |
| `client.message_box_display({ text, type, title, styleclass, onclose, actions, emphasizedaction, initialfocus, details })` | with its options; an object with a `text` key is the parameters by name |
| `client.message_toast_display(text)` | a transient toast |
| `client.message_toast_display({ text, duration, onclose })` | with its options |

## Navigation

| | |
|---|---|
| `client.nav_app_call(app)` | show another app on top of this one. `app` is a registered name, a `defineApp` class, an instance, or what `get_app(id)` answered |
| `client.nav_app_call(app, fields)` | cap2UI5's own: preset fields of the called app — what an ABAP app does between `NEW` and `nav_app_call( )`. An unknown field throws |
| `client.nav_app_call({ app, tag, keep_messages })` | since 0.8.0, by name: `tag` says why this app calls — it reads it back with `get_nav_tag()` on the roundtrip the called app returns, which `check_on_nav_back()` tells. `keep_messages: true` shows the toasts and boxes queued in this roundtrip after the called app has rendered, instead of dropping them |
| `client.nav_app_leave()` | hand the screen back to the caller |
| `client.nav_app_leave({ app, event, r_data, keep_messages })` | … or to `app`. `event` is what the caller finds in `get_event()`, `r_data` what it finds in `get().r_event_data` — typed, object keys lowercase. `keep_messages` since 0.8.0, as above |

Both are scheduled for the end of the roundtrip, so they are usually the last
thing a branch does. See [Navigation](../guide/navigation).

## Timer

Since 0.8.0.

| | |
|---|---|
| `client.timer_set({ event, delay_ms, no_busy })` | **declare** the repeating timer of this app: the event `event` is raised every `delay_ms` milliseconds for as long as the app has the screen — the framework keeps it running. `no_busy: true` leaves the busy indicator alone |
| `client.timer_stop()` | end it |

Measured on the wire only: the answer to a roundtrip that calls `timer_set( )`
declares the event and the delay to the browser, and the one that calls
`timer_stop( )` does not. A ticking browser was not run for this page.

## Hash and app state

| | |
|---|---|
| `client.hash_set(val)` | push a hash onto the browser history — see below |
| `client.hash_replace(val)` | rewrite the hash without a history entry — see below |
| `client.app_state_set_active(val = true)` | keep this app's state id in the URL |
| `await client.app_state_get_href()` | the link to this state — see [Lifecycle and queries](#lifecycle-and-queries) |

With 0.8.0 `hash_set( )` and `hash_replace( )` write the URL **only for an app
that owns the hash**: one whose view registered a listener with
`client.cs_event.hash_attach_changed`. That is abap2UI5 `1.151.0`'s decision;
without the listener nothing is written. On the wire the request still goes
out — as `S_FRONT.NAV`, measured — and whether the URL changes is decided in
the browser, which was not run for this page.

## Constants

`client.cs_event`, `client.cs_view`, `client.cs_nav_mode`, `client.cs_device`
and `client.cs_transition` are the interface's constant structures, read from
the runtime — a constant upstream adds is one the client has. The same are
exported as
`z2ui5_if_client`, as an ABAP app reads them:

```js
import { z2ui5_if_client } from "@cap2ui5/cds-plugin";

client.follow_up_action({ val: z2ui5_if_client.cs_event.location_reload });
```

## Escape hatch

| | |
|---|---|
| `client.raw` | the transpiled `z2ui5_if_client` itself. **Async** — every call needs `await` |

Its methods are the ABAP ones with `~` written as `$`, and they answer ABAP
values:

```js
const first = (await client.raw.z2ui5_if_client$get_event_arg({ v: 1, result: 1 })).get();
```

An app should not need it: since 0.5.0 `client.get_event_arg(v)` answers every
argument itself.

## Obsolete and unsupported

| | |
|---|---|
| `set_session_stateful()` | **not supported in a JavaScript app**, throws. The app's state is in its fields, which are in the draft. A *transpiled ABAP* app can call it: since 0.5.0 its session is kept per CAP user, in the process — a restart or a second instance without sticky routing loses it. See [Deployment](../reference/deployment#scaling) |

### Removed with 0.9.0

Replace `client._event_client(…)` with `client.follow_up_action({ val, view, t_arg })`
in view attributes. `client.window_bind_tab(…)` is gone as well — see
[Paging a large result](#paging).

### Removed with 0.8.0 {#removed-with-0-8-0}

The client has exactly the methods the hosted runtime's `z2ui5_if_client`
has. abap2UI5 `1.151.0` took these away, so with plugin 0.8.0 a call fails
("is not a function"), as it fails to compile in ABAP:

| | write instead |
|---|---|
| `_bind_edit()` | `_bind()`, with the same parameters — it was `_bind()` under another name |
| `view_model_update()`, `popup_model_update()`, `popover_model_update()`, `nest_view_model_update()`, `nest2_view_model_update()` | nothing: delete the call. They did nothing; changed bound data is pushed on its own |
| `window_get_row()` | nothing: it belonged to the windowed table, which is gone since 0.9.0 — see [Paging a large result](#paging) |

The names of cap2UI5 0.1.0 (`c.isDisplay`, `c.bind()`, `c.navTo()` …) throw
an error naming the method that replaces each, rather than answering
`undefined`. The full mapping is in the plugin's
[CHANGELOG](https://github.com/cap2UI5/cap2UI5/blob/main/plugin/CHANGELOG.md), under 0.2.0.

## Next

- [**App Interface**](./app-interface) — `defineApp`, `t` and `defineExit`
- [**App Lifecycle**](../guide/lifecycle) — when each branch runs
