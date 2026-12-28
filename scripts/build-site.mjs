// One published site, built from this checkout: the landing page (home/) at
// its root, the documentation (site/) under docs/, the samples gallery
// (samples/gallery) under samples/. Three repositories used to publish these
// three parts, each on its own schedule, with a "stable pin" file to keep
// them describing the same version; built from one commit they cannot differ.
//
//   node scripts/build-site.mjs [--out _site] [--skip-build]
//
// SITE_BASE is the path the site is served under ("/" by default,
// "/cap2UI5/" on this repository's GitHub Pages). Only the documentation
// needs it - VitePress writes absolute links; the landing page and the
// gallery link to each other and to the documentation relatively.
// --skip-build assembles what the two builds left behind (CI builds the
// gallery and the documentation in their own steps, with their own checks).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const out = path.resolve(args.includes("--out") ? args[args.indexOf("--out") + 1] : path.join(ROOT, "_site"));
const at = (...parts) => path.join(ROOT, ...parts);
const run = (workspace, script) => execFileSync("npm", ["--workspace", workspace, "run", script], { cwd: ROOT, stdio: "inherit" });

if (!args.includes("--skip-build")) {
  run("samples", "gallery:build");
  run("site", "docs:build");
}
const gallery = at("samples/app/playground");
const docs = at("site/docs/.vitepress/dist");
for (const [dir, how] of [[gallery, "npm --workspace samples run gallery:build"], [docs, "npm --workspace site run docs:build"]]) {
  if (!fs.existsSync(path.join(dir, "index.html"))) throw Error(`${path.relative(ROOT, dir)} is not built - ${how}`);
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

// ---- the landing page, with what the checkout knows filled in ---------------
const version = JSON.parse(fs.readFileSync(at("plugin/package.json"), "utf8")).version;
const { pin, catalog } = JSON.parse(fs.readFileSync(path.join(gallery, "catalog.json"), "utf8"));
const slots = { __VERSION__: version, __SAMPLES__: String(catalog.length), __SAMPLES_PIN__: pin };
for (const name of fs.readdirSync(at("home"))) {
  if (["test", "README.md", "LICENSE"].includes(name)) continue;
  fs.cpSync(at("home", name), path.join(out, name), { recursive: true });
}
let page = fs.readFileSync(path.join(out, "index.html"), "utf8");
for (const [slot, value] of Object.entries(slots)) {
  if (!page.includes(slot)) throw Error(`home/index.html has no ${slot}`);
  page = page.replaceAll(slot, value);
}
if (/__[A-Z_]+__/.test(page)) throw Error(`home/index.html has a slot this script does not fill: ${page.match(/__[A-Z_]+__/)[0]}`);
fs.writeFileSync(path.join(out, "index.html"), page);

// ---- the documentation and the gallery ---------------------------------------
fs.cpSync(docs, path.join(out, "docs"), { recursive: true });
fs.cpSync(gallery, path.join(out, "samples"), { recursive: true });
// GitHub Pages runs Jekyll over what it is given unless told not to
fs.writeFileSync(path.join(out, ".nojekyll"), "");

// ---- every link between the three parts lands on a file ------------------------
const missing = [];
const target = (from, href) => {
  const clean = href.split(/[#?]/)[0];
  if (!clean || /^[a-z]+:/i.test(clean) || clean.startsWith("//")) return null;
  return path.resolve(path.dirname(from), clean);
};
for (const file of ["index.html", "samples/index.html", "samples/migrate.html"]) {
  const from = path.join(out, file);
  for (const [, href] of fs.readFileSync(from, "utf8").matchAll(/(?:href|src|poster)="([^"]+)"/g)) {
    const to = target(from, href);
    if (!to || !to.startsWith(out)) continue;
    // VitePress writes clean URLs: docs/guide/x is docs/guide/x.html
    if (![to, to + ".html", path.join(to, "index.html")].some((f) => fs.existsSync(f) && fs.statSync(f).isFile())) missing.push(`${file} -> ${href}`);
  }
}
if (missing.length) throw Error("links that lead nowhere:\n  " + missing.join("\n  "));

console.log(`site: cap2UI5 ${version}, ${catalog.length} samples, in ${path.relative(process.cwd(), out) || "."}`);
