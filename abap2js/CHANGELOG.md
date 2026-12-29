# Changelog

All notable changes to `@cap2ui5/abap2js` are recorded here. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the
versions [Semantic Versioning](https://semver.org/spec/v2.0.0.html). While the
version starts with 0, a minor release may break the API.

## [Unreleased]

### Removed

- **Breaking: the commands `create`, `add`, `doctor`, `check` and `upgrade`
  are gone**, with the starters they wrote and the unpublished
  `create-cap2ui5` generator that shared them. `cap2ui5` has one command
  again, `abap2js`. A first app in a CAP project is `cds add cap2ui5`, CAP's
  own way to add a plugin's files; a project is `cds init`.

- Translate bounded integer series, integer sorting, optional indexed reads, a single boolean row update, string predicates, splitting and additional loops. Unsupported variants still report their source position.

## [0.11.0] - 2026-12-22

- Translate DELETE itab WHERE on standard tables and preserve literal row defaults in VALUE. Add CRUD and master-detail starter options.

## [0.10.0] - 2026-12-21

- Project scaffolding, app and sample generation, doctor, check and upgrade commands.

## [0.9.0] - 2026-12-21

### Changed

- **Versioned on its own**, no longer in lockstep with `@cap2ui5/cds-plugin`.
  It names the plugin as a peer `^0.9.0` - the plugin's minor it is built
  and tested with, as `plugin/README.md` asks of any package built on it -
  where it said `>=0.8.0`, which let npm pair it with a plugin minor that
  may break it.
- `client->app_state_get_href( )` and `client->get_app( id )` translate to an
  awaited call, and `main( )` to an `async main( )` - the client answers them
  asynchronously now (`@cap2ui5/cds-plugin`'s CHANGELOG). In a method other
  than `main( )` they are refused.

### Fixed

Where ABAP and JavaScript answer differently, the translation now answers
as ABAP does - or refuses:

- A TYPE p local keeps its decimals. `+`, `-`, `+=` and `-=` into one were
  JavaScript float arithmetic (`0.1 + 0.2` stored `0.30000000000000004`); they
  are rounded half away from zero to the local's decimals now, as ABAP rounds.
  `*=` on one is refused, as `*` already was.
- `IMPORTING VALUE( )` of a structure or table is the method's own copy: a
  write to it reached the caller's variable.
- `SWITCH` with more than one `WHEN` evaluated a call in its operand once per
  `WHEN`; the operand is bound once now.
- `LOOP AT … INTO ls` where `ls` came from `DATA(ls) = …` declared it `const`,
  and the loop threw on its first row.
- `LOOP AT … INTO ls WHERE a = ls-a`: the filter's row shadowed `ls`, and the
  condition compared every row with itself.
- An integer literal with leading zeros (`010`) was an octal number or a
  syntax error in JavaScript.
- `BOOLC( )` (`'X'` or `' '`, where `abap_false` is `''`), an abap_bool local
  given anything but an abap_bool, and an own method named `main` - which is
  `z2ui5_if_app~main` in JavaScript - are refused.
- **Names are not case-sensitive**, as in ABAP: `ls-Name` and `ls-name` were
  two properties, a parameter declared `IV_FIRST` another than the
  `iv_first` a call named, and an attribute `MV_Name` a field `defineApp( )`
  refuses. Every name is lowercase in the translation; literals and comments
  keep their case.
- `DATA(lv) = 'A'.` is a TYPE c of the literal's length, as ABAP types it -
  a later `lv = 'EDIT'` keeps `'E'`. So is a `COND #` / `SWITCH #` whose
  first THEN is a `'…'` literal.
- A text in arithmetic makes the calculation decimal, as in ABAP: stored
  into an integer it is rounded (`i = s + 1` with `2.7` is 4, `i *= '1.5'`
  with 5 is 8, where the literal was rounded to 2 first); `**` is a TYPE f.
- `COND` / `SWITCH` convert every THEN and ELSE to their type, or refuse:
  `COND i( … ELSE lv_text )` held the text.
- `SWITCH` compares a text and a number as numbers, as `CASE` does, or
  refuses a number on a text.
- `IF meth( )` is `IS NOT INITIAL`: an empty table, `"0000"` and
  `"00000000"` were true.
- `APPEND` converts the value to the row type: `APPEND lv TO string_table`
  appended a number.
- A TYPE n or c constant and `DEFAULT` are fitted as a `DATA … VALUE` is
  (`'5'` into n LENGTH 3 is `'005'`), and a TYPE n is compared with a text as
  a number.
- Refused, where the translation answered otherwise: `LOOP AT … INTO` an
  attribute or a component, `APPEND` / `INSERT LINES OF … FROM / TO`,
  `INSERT … INTO itab` without `TABLE`, `&&=` on a TYPE c or n, and a value
  that is no abap_bool passed to an abap_bool parameter.
- `itab[ n ]` past the end and `substring( )` outside the text throw, as
  `CX_SY_ITAB_LINE_NOT_FOUND` and `CX_SY_RANGE_OUT_OF_BOUNDS` do. On a table
  of strings, a missing row read as `undefined`, and `substring( )` returned
  less text than asked for.
- `CO` and `CN` count the trailing blanks of a TYPE c and of a `'…'` literal:
  a `c LENGTH 10` holding `'123'` is not `CO '0123456789'`.
- `to_upper( )`, `to_lower( )`, `CS`, `NS` and `find( case = abap_false )`
  change case one character at a time, as ABAP does: ``to_upper( `straße` )``
  is `STRAßE`, not `STRASSE`.
- `numofchar( )` does not count trailing blanks.
- A text function converts a number argument to text, as ABAP does:
  `strlen( lv_int )` was `undefined`.
- `index.d.ts` declares `library( )` and the `library` option, which the
  package exports and `abap2js( )` reads.
- A builtin on a number literal (`strlen( 42 )`) wrote `42.length`, a syntax
  error in the module.
- `cap2ui5 abap2js` writes a namespaced class (`/ABC/CL_X`) as abapGit names
  its file, `#abc#cl_x.js`, where it threw on the missing directory.

### Added

- The package. The translator and the `cap2ui5 abap2js` command were part of
  `@cap2ui5/cds-plugin` up to 0.8.0 (its CHANGELOG has their history); they
  are a package of their own so that `@abaplint/core`, which only translating
  needs, is a dependency here and installed with no project that only serves
  apps. It is a real dependency now, not an optional peer.
- Classes are translated against the `downport/` sources of the
  `@abap2ui5/node-runtime` that `@cap2ui5/cds-plugin` pins - the framework
  the project serves - found through the plugin, a peer dependency.

### Removed

- **`window_bind_tab( )` is no longer translated.** abap2UI5 removed the
  windowed table after 1.152.0 and the client of `@cap2ui5/cds-plugin` does
  not have the method any more, so a class that calls it is refused -
  `z2ui5_if_client has no method window_bind_tab` - as a call to any method
  the interface lacks is, on the pinned runtime 1.151.0 too, which still
  declares it.
