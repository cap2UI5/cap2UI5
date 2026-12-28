// The built gallery (npm run gallery:build), read as files: what the page will
// fetch is there, a Run names ABAP originals that exist at the pin, and nothing
// in it stands in for the framework - the gallery runs the real one or none.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const out = "app/playground";
const { pin, catalog } = JSON.parse(fs.readFileSync(path.join(out, "catalog.json"), "utf8"));
assert.equal(pin, fs.readFileSync("ABAP2UI5_SAMPLES_PIN", "utf8").trim(), "the catalogue names the pinned originals");

const apps = fs.readdirSync("srv/apps").filter((f) => /^z2ui5_cl_smp_app_\d+\.js$/.test(f));
assert.equal(catalog.length, apps.length, "one catalogue entry per sample");

const originals = process.env.ABAP_SAMPLES || ".deps/gallery";
const stems = new Set(catalog.map((x) => x.app.toLowerCase()));
for (const item of catalog) {
  const { js, abap } = JSON.parse(fs.readFileSync(path.join(out, item.id + ".json"), "utf8"));
  assert.equal(js, fs.readFileSync(`srv/apps/${item.app.toLowerCase()}.js`, "utf8"), item.app);
  assert.match(abap, new RegExp(`CLASS\\s+${item.app}\\s+DEFINITION`, "i"), `${item.app}: its ABAP original`);
  assert.ok(fs.existsSync(path.join(out, item.id + ".zip")), `${item.id}.zip`);
  // Run sends these to abap2UI5's playground by their URL at the pin
  for (const stem of [item.app.toLowerCase(), ...item.uses]) {
    assert.ok(fs.existsSync(path.join(originals, "src", stem + ".clas.abap")), `${item.app} runs ${stem}, which the pin has`);
  }
  for (const stem of item.uses) assert.ok(stems.has(stem), `${item.app} uses ${stem}, a sample of this package`);
}

// every file a page names is in the build
for (const page of ["index.html", "migrate.html"]) {
  const html = fs.readFileSync(path.join(out, page), "utf8");
  for (const [, ref] of html.matchAll(/(?:src|href)="([^"/:#?]+\.(?:js|css|json|html))"/g)) {
    assert.ok(fs.existsSync(path.join(out, ref)), `${page} names ${ref}`);
  }
}

// no stand-in for the framework's client: the code lab's QuickJS worker and
// its hand-written client are gone, and stay gone
const built = fs.readdirSync(out);
for (const gone of ["worker.js", "lab.html", "lab.js", "studio.html", "studio.js", "surface.html", "preview.html", "emscripten-module.wasm"]) {
  assert.ok(!built.includes(gone), `${gone} is not part of the gallery`);
}
const page = fs.readFileSync(path.join(out, "gallery.js"), "utf8");
assert.match(page, /abap2ui5\.github\.io\/browser-playground\//, "Run is abap2UI5's playground");
console.log(`${catalog.length} samples in the gallery, each with its ABAP original at ${pin.slice(0, 7)}`);
