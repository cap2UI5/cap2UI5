# cap2UI5 — the documentation

The VitePress documentation of [**cap2UI5**](https://github.com/cap2UI5/cap2UI5#readme),
the CAP plugin that hosts [abap2UI5](https://github.com/abap2UI5/abap2UI5). It
is a workspace of the cap2UI5 repository and describes the checkout it is in.
Published, with the landing page and the samples gallery, as one site:
[cap2ui5.github.io/cap2UI5/docs/](https://cap2ui5.github.io/cap2UI5/docs/).

To try cap2UI5, follow the Quickstart there
([source](docs/guide/getting-started.md)): a CAP project,
`npm add @cap2ui5/cds-plugin`, `cds watch`.

## Develop locally

Dependencies are installed at the repository root, once (`npm install` there,
after `runtime/` is filled — the repository's [README](../README.md#this-repository)).
Then, in `site/`:

```bash
npm run docs:dev         # http://localhost:5173/docs/
```

## Build

```bash
npm run docs:build       # → docs/.vitepress/dist
npm run docs:preview     # → preview server
```

The build takes the path it is served under from `SITE_BASE` (`/` unless set)
and puts the documentation at `<SITE_BASE>docs/`; `SITE_ORIGIN`
(`https://cap2ui5.github.io` unless set) is the origin in the sitemap and in
`llms.txt`. The published site is assembled at the repository root:

```bash
SITE_BASE=/cap2UI5/ node scripts/build-site.mjs   # landing page, documentation, gallery → _site/
```

## Check before you commit

```bash
npm run check            # verify-refs, then the build
npm run check:ci         # the same, and a missing runtime/downport is a failure — what CI runs
```

`verify-refs` is the gate on whether the prose is still true about the code:

- every path, class and `?app_start=` named in the pages must exist in this
  checkout — the framework's classes in `runtime/downport/`, which
  `scripts/assemble-runtime.sh` fills,
- every import from `@cap2ui5/cds-plugin` in a code example must name
  something the package exports, every `cds.requires.cap2ui5.<option>` an
  option the plugin has,
- every runtime release number must be the pinned one or an explained piece
  of history,
- no link may name the site's host or one of the repositories that moved into
  this one,
- every internal anchor must exist.

**Without an assembled `runtime/` it skips the class check and says so**; a
green `npm run check` on a fresh clone proves less than `npm run check:ci`.
Deliberate exceptions live in `docs/.verify-refs-ignore`, each with a reason.

## Structure

The layout, the ground truth about the repository and the rules for linking
are in **[AGENTS.md](AGENTS.md)** — read it before making any change.

## License

MIT — see [LICENSE](./LICENSE).
