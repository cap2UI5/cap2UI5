#!/usr/bin/env bash
set -euo pipefail
root=$PWD
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(cd create && npm pack --pack-destination "$tmp")
cd "$tmp"
npm install ./create-cap2ui5-*.tgz
node_modules/.bin/create-cap2ui5 books --ts --bookshop --samples --translator --agent
cd books
export NODE_PATH="$PWD/node_modules"
npm install
node "$root/abap2js/bin/cap2ui5.js" add app Customers
node "$root/abap2js/bin/cap2ui5.js" add sample 493
npm run build
node "$root/abap2js/bin/cap2ui5.js" check
