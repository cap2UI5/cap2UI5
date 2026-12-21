#!/usr/bin/env sh
# Reproduce the PostgreSQL evaluation in a development workspace. The
# downport rewrites upstream sources, so it only runs in a fresh checkout.
set -eu
cd "$(dirname "$0")/.."
ref=01935f8a700fad7d78c44822e1cc8200b7e04f4c
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
(
  cd "$scratch"
  git init -q
  git fetch --depth 1 https://github.com/abap2UI5/abap2UI5.git "$ref"
  git checkout -q --detach FETCH_HEAD
  test "$(git rev-parse HEAD)" = "$ref"
  npm ci --no-audit --no-fund
  npm run auto_downport
  npm run auto_transpile
)
sh scripts/assemble-runtime.sh "$scratch"
npm install --no-audit --no-fund
node --input-type=module -e '
  import { createRequire } from "node:module";
  const load = createRequire(new URL("./plugin/package.json", import.meta.url));
  const pkg = load("@abap2ui5/node-runtime/package.json");
  if (pkg.abap2ui5?.commit !== process.argv[1]) throw new Error("unexpected runtime commit");
  const host = await import(load.resolve("@abap2ui5/node-runtime"));
  console.log(load("./lib/host-contract").contractV1(host, true));
' "$ref"
