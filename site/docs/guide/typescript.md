# TypeScript

`@cap2ui5/cds-plugin` ships TypeScript declarations (`index.d.ts`) for
everything it exports: `defineApp`, the client `main( )` receives (`Client`),
the field declarations `t`, the view builder and `defineExit`. The
[signatures](../api/generated) are generated from that file.

Two things to know before the example:

- **The plugin loads `.js`, `.mjs` and `.cjs` from `srv/apps/`** — no `.ts`.
  A TypeScript app is compiled into that directory before CAP starts.
- **The client is typed by the app's class.** `Client<Books>` knows the fields
  of `Books`, so a field name in a binding is checked.

## A typed app

In an ES module project (what `cds init --nodejs` creates), save this as
`src/books.ts`:

```ts
import { defineApp, type Client } from "@cap2ui5/cds-plugin";

const TITLES = ["Jane Eyre", "The Raven", "Emma"];

class Books {
  index = 0;
  title = TITLES[0];

  main(client: Client<Books>) {
    if (client.check_on_navigated()) {
      client.view_display(`<mvc:View xmlns:mvc="sap.ui.core.mvc" xmlns="sap.m" displayBlock="true" height="100%">
        <Shell><Page title="Books">
          <Title text="${client._bind("title")}"/>
          <Button text="Next book" press="${client._event("NEXT")}"/>
        </Page></Shell>
      </mvc:View>`);
    } else if (client.check_on_event("NEXT")) {
      this.index = (this.index + 1) % TITLES.length;
      this.title = TITLES[this.index];
    }
  }
}

defineApp("BOOKS", Books);
```

and a `tsconfig.json` that writes the JavaScript where the plugin looks for
apps:

```json
{
  "compilerOptions": {
    "target": "es2022",
    "module": "nodenext",
    "strict": true,
    "skipLibCheck": true,
    "rootDir": "src",
    "outDir": "srv/apps"
  },
  "include": ["src"]
}
```

```bash
npm add -D typescript
npx tsc
cds watch
```

`srv/apps/books.js` is the app, and `cds watch` prints its address,
`…/sap/bc/z2ui5?app_start=BOOKS`. Click **Next book** twice.

The class is named and passed to `defineApp`, rather than written inline as
`defineApp("BOOKS", class { … })`: TypeScript does not infer the parameter of
a method in a class expression, so under `strict` an inline `main(client)` is
an error ("implicitly has an 'any' type"). The named class is also what
`Client<Books>` refers to.

## What is checked

Change `client._bind("title")` to `client._bind("titel")` and run `npx tsc`
again: the call no longer compiles. `_bind( )`, `_bind_path( )` and the `tab`
of a cell binding take a field of the app by its name, or a component of a
structure field as ABAP names it (`"s_order-customer"`).

Also checked: the name and the shape of every client method's parameters
(`client.message_box_display({ text, type })`), the constants
(`client.cs_event.…`), `t` — `t.table({ id: 0, name: "" })` is typed as an
array of that row — and the options of `defineApp` and `defineExit`.

Not checked: event names. `client._event("NEXT")` and
`client.check_on_event("NEXT")` are two strings, and nothing ties one to the
other. Nor the XML of a view, which is text.

## Without a compiler

A JavaScript app gets the same checks from the declarations, in an editor or
with `tsc --noEmit --allowJs --checkJs`, through a JSDoc annotation:

```js
// @ts-check
import { defineApp } from "@cap2ui5/cds-plugin";

class Hello {
  name = "";

  /** @param {import("@cap2ui5/cds-plugin").Client<Hello>} client */
  main(client) {
    if (client.check_on_navigated()) {
      client.view_display(`… <Input value="${client._bind("name")}"/> …`);
    }
  }
}

defineApp("HELLO", Hello);
```

Nothing checks an app that is neither compiled nor annotated: a mistyped
field name then throws at runtime, on the roundtrip that binds it, and the
error names the app's fields.

::: info Measured for this page
The TypeScript example above compiles with TypeScript 5.9 against the
declarations of the plugin in the repository, the misspelt binding is refused
in both forms, and the inline class is refused under `strict`. The compiled
module was not served for this page; it is the same class the other examples
are.
:::

## What went with 0.12

0.9.0 to 0.11.0 had a second, typed way to write an app, `defineScreen`;
0.10.0 and 0.11.0 also a `control( )` helper that checked a few controls'
properties, and `cap2ui5` commands that wrote and checked TypeScript starters
(`create`, `add`, `doctor`, `check`, `upgrade`). 0.12.0 removes them — see
[Upgrade to 0.12](./upgrade-012). What they typed about state and the client,
`Client<App>` types for a `defineApp` class.

## Next

- [**Plugin API signatures**](../api/generated) — every exported declaration
- [**`client` — `z2ui5_if_client`**](../api/client) — the methods, with their rules
- [**Data Binding**](./data-binding) — `t` and the types in practice
