// Where this documentation is served, in one place: docs/.vitepress/config.mjs
// and scripts/llms.mjs both need it, and must agree.
//
// The published site is assembled by the repository's scripts/build-site.mjs:
// the landing page (home/) at <SITE_BASE>, this documentation at
// <SITE_BASE>docs/, the samples gallery at <SITE_BASE>samples/. SITE_BASE is
// "/" unless the environment says otherwise - "/cap2UI5/" on this
// repository's GitHub Pages. SITE_ORIGIN is the host, for the few things that
// need an absolute URL (og:image, the sitemap, llms.txt).
const slashed = (value) => ("/" + String(value || "") + "/").replace(/\/+/g, "/");

/** the path the whole site is served under, with a slash at both ends */
export const SITE_BASE = slashed(process.env.SITE_BASE);
/** the path of this documentation: VitePress' `base` */
export const DOCS_BASE = SITE_BASE + "docs/";
/** scheme and host, without a trailing slash */
export const SITE_ORIGIN = String(process.env.SITE_ORIGIN || "https://cap2ui5.github.io").replace(/\/+$/, "");
/** this documentation, absolute, without a trailing slash */
export const DOCS_URL = SITE_ORIGIN + DOCS_BASE.replace(/\/$/, "");

/** `site:samples/?mode=js#494` - a path in the published site outside the
 *  documentation - as the path a browser asks for. */
export const SITE_LINK = /^site:\/*/;
export const sitePath = (link) => SITE_BASE + String(link).replace(SITE_LINK, "");
