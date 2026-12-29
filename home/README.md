# home/ - the landing page

The page at the root of the published site. Static: `scripts/build-site.mjs`
copies it into the site and fills in `__VERSION__` (the packages' version),
`__SAMPLES__` (how many samples the package has) and `__SAMPLES_PIN__` (the
commit of abap2UI5/samples the samples were translated from). `portal.css`
and `portal.js` are the bar every page of the site carries; the gallery and
the documentation take them from here.

The running frame is abap2UI5's browser playground with the ABAP original of
a sample - the real framework. Nothing on this page imitates the framework's
client; see `samples/README.md` for why.

Run `node --test` in this directory for the page's checks.
