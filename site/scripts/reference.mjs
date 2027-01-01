// Generates docs/api/generated.md from the plugin's declarations in this
// checkout - plugin/index.d.ts is parsed, never loaded. One section: the site
// and the package are built from the same commit, so there is no second
// "channel" to describe.
import fs from 'node:fs'
import path from 'node:path'
import { API } from 'typescript/sync'
import { SyntaxKind, isInterfaceDeclaration, isMethodSignatureDeclaration } from 'typescript/ast'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const SITE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
// the repository this site is in; CAP2UI5_DIR reads another checkout, as verify-refs does
const REPO = path.resolve(process.env.CAP2UI5_DIR || path.join(SITE, '..'))
const read = file => fs.readFileSync(path.join(REPO, 'plugin', file), 'utf8')

const pkg = JSON.parse(read('package.json'))
const pin = pkg.dependencies['@abap2ui5/node-runtime']
assert.match(pkg.version, /^\d+\.\d+\.\d+$/, 'plugin/package.json has no version')
assert.match(pin ?? '', /^\d+\.\d+\.\d+$/, 'plugin/package.json does not pin @abap2ui5/node-runtime exactly')

// Declarations are linked at the commit they were read at, so a line number
// stays right. Without git (a tarball), or with index.d.ts changed and not
// committed, the commit would name another text: link the branch then.
const git = (...args) => execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
let ref = 'main'
try {
  if (!git('status', '--porcelain', '--', 'plugin/index.d.ts')) ref = git('rev-parse', 'HEAD')
} catch {}
const root = 'https://github.com/cap2UI5/cap2UI5/blob/' + ref

// TypeScript 7 has no compiler in the package any more: the parser is the
// native one, asked through its API, and a file's syntax errors are the
// program's to report (`parseDiagnostics` on the source file is gone).
const api = new API()
const declarations = path.join(REPO, 'plugin', 'index.d.ts')
const program = api.createProgram([declarations], { noLib: true, noResolve: true, types: [] })
const source = program.getSourceFile(declarations)
assert(source, 'plugin/index.d.ts is not in the program')
assert.equal(program.getSyntacticDiagnostics(declarations).length, 0, 'plugin/index.d.ts does not parse')
const client = source.statements.find(s => isInterfaceDeclaration(s) && s.name.text === 'Client')
assert(client, 'plugin/index.d.ts declares no interface Client')
const methods = client.members.filter(isMethodSignatureDeclaration)
for (const name of ['_bind', '_event', 'view_display', 'check_on_navigated'])
  assert(methods.some(m => m.name.getText() === name), 'Client has no ' + name)

const exported = source.statements.filter(s => s.modifiers?.some(m => m.kind === SyntaxKind.ExportKeyword) && s.name)
assert(exported.some(s => s.name.getText() === 'defineApp'), 'plugin/index.d.ts does not export defineApp')
const signatures = exported.map(s => {
  const name = s.name.getText()
  const line = source.getLineAndCharacterOfPosition(s.getStart()).line + 1
  const entries = name === 'Client'
    ? methods.map(m => '#### ' + m.name.getText() + '\n\n```ts\n' + m.getText() + '\n```').join('\n\n')
    : '```ts\n' + s.getText() + '\n```'
  return '### ' + name + '\n\n[Declaration](' + root + '/plugin/index.d.ts#L' + line + ')\n\n' + entries
})

fs.writeFileSync(path.join(SITE, 'docs/api/generated.md'),
  '# Plugin API signatures\n\n' +
  'Generated from [`plugin/index.d.ts`](' + root + '/plugin/index.d.ts)' +
  (ref === 'main' ? '' : ' at commit `' + ref.slice(0, 7) + '`') +
  ': the declarations of `@cap2ui5/cds-plugin` ' + pkg.version +
  ', which pins `@abap2ui5/node-runtime` ' + pin + '. ' +
  'Whether that version is on npm is on the [versions page](../guide/versions).\n\n' +
  '[Plugin guide](' + root + '/plugin/README.md) · [Changes](' + root + '/plugin/CHANGELOG.md)\n\n' +
  '## Signatures\n\n' +
  signatures.join('\n\n') + '\n')
api.close()
