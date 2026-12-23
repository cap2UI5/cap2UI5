# Create a cap2UI5 app

Preview from the repository with `cd create && npm pack` and install the generated tarball in a temporary project. Run `npx --no-install create-cap2ui5`.

After separate publication, `npm create cap2ui5@latest` starts the same prompts.
For a non-interactive starter use `create-cap2ui5 shop --ts --bookshop --samples --agent --translator`.
The book selector is local. The full database example lives in examples/bookshop.
Run `npm install` and `npm start` in the new folder. Use Node 22+.
The mtx profile needs tenant subscriptions. The CF manifest requires an enterprise database option, real service names, schema deployment and a configured approuter before use.

Choose `--crud` for editable cities or `--master-detail` for selection.
Both use app state scoped to a draft. They do not create a shared database.
Run `bash scripts/test-create.sh` from the repository root before release.

First publication requires an authorized maintainer to check availability
of the npm name and run `npm publish --access public` in create. Configure
npm trusted publishing for cap2UI5/cap2UI5 and create.yml, then use a
matching create-cap2ui5@VERSION tag on subsequent reviewed commits.

Choose agent-app for a bookshop with MCP enabled. Include the translator
for the CLI. After installing dependencies run
`npx --no-install cap2ui5 doctor --json` with the development CLI to check
CAP, the runtime pin, queue settings and extension peer compatibility.
Keep agent access local until authentication and roles are configured.
