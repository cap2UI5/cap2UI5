#!/usr/bin/env bash
set -euo pipefail
root=$PWD
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(cd create && npm pack --pack-destination "$tmp")
if [[ ${1:-} == --candidate ]]; then
  npm pack --workspace runtime --workspace plugin --workspace agent --workspace abap2js --pack-destination "$tmp"
fi
cd "$tmp"
npm install ./create-cap2ui5-*.tgz
node_modules/.bin/create-cap2ui5 books --ts --bookshop --samples --translator --agent
(
  cd books
  export NODE_PATH="$PWD/node_modules:$tmp/node_modules"
  if [[ ${1:-} == --candidate ]]; then
    # Neither the new packages nor the matching samples need to be on npm yet.
    node -e '
      const p=require("./package.json");
      for (const [name,version] of Object.entries({...p.dependencies,...p.devDependencies})) {
        if (name.startsWith("@cap2ui5/") && name !== "@cap2ui5/samples")
          require("node:fs").accessSync("../cap2ui5-"+name.split("/")[1]+"-"+version+".tgz");
      }'
    npm pkg delete devDependencies.@cap2ui5/samples
    npm install ../abap2ui5-node-runtime-*.tgz ../cap2ui5-*.tgz
  else
    npm install
    node "$root/abap2js/bin/cap2ui5.js" add sample 493
  fi
  node "$root/abap2js/bin/cap2ui5.js" add app Customers
  npm run build
  node "$root/abap2js/bin/cap2ui5.js" check
)
for template in crud master-detail; do
  node_modules/.bin/create-cap2ui5 "$template" --ts "--$template"
  ln -s "$tmp/books/node_modules" "$template/node_modules"
  books/node_modules/.bin/tsc -p "$template"
done
for template in hello agent-app; do
  flags=("$template")
  if [[ $template == agent-app ]]; then flags+=(--agent-app); fi
  node_modules/.bin/create-cap2ui5 "${flags[@]}"
  ln -s "$tmp/books/node_modules" "$template/node_modules"
  (cd "$template" && NODE_PATH="$PWD/node_modules:$tmp/node_modules" node "$root/abap2js/bin/cap2ui5.js" doctor --json && node --check srv/apps/hello.js)
done
node "$root/scripts/verify-starters.mjs"
