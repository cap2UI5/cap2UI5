import {test} from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";

const html = readFileSync("index.html", "utf8");

test("every local file the landing page names is here", () => {
  for (const [, ref] of html.matchAll(/(?:src|href|poster)="([^"/:#?]+)"/g)) assert.ok(existsSync(ref), ref);
  assert.ok(html.includes("npm add @cap2ui5/cds-plugin"));
});

test("the running frame is abap2UI5's playground, not an imitation of the client", () => {
  assert.match(html, /abap2ui5\.github\.io\/browser-playground\/embed\/abap2ui5-embed\.js/);
  assert.match(html, /class="abap2ui5-demo"[^>]*data-src="https:\/\/raw\.githubusercontent\.com\/abap2UI5\/samples\/__SAMPLES_PIN__\//s);
  for (const gone of ["demo.js", "preview.html", "orders.js", "lab.html", "studio.html"]) assert.ok(!html.includes(gone), gone);
});

test("what the build fills in is on the page", () => {
  for (const slot of ["__VERSION__", "__SAMPLES__", "__SAMPLES_PIN__"]) assert.ok(html.includes(slot), slot);
});
