// Exports the built pages as text: llms.txt (an index) and llms-full.txt (the
// Markdown of every page) beside the built site. Runs after `vitepress build`
// and asserts that every page it lists was built.
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { DOCS_URL, SITE_ORIGIN, sitePath } from './site.mjs'

const DOCS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'docs')
const DIST = path.join(DOCS, '.vitepress', 'dist')
const version = JSON.parse(fs.readFileSync(path.join(DOCS, '..', '..', 'plugin', 'package.json'), 'utf8')).version

// a page's `site:` links (the gallery, the landing page) as absolute URLs
const absolute = md => md.replace(/\]\((site:[^)\s]*)/g, (_, link) => '](' + SITE_ORIGIN + sitePath(link))

const index = ['# cap2UI5', '', '> Server-driven UI5 with SAP CAP: abap2UI5 hosted in a CAP project. These pages describe @cap2ui5/cds-plugin ' + version + '.', '']
const full = [...index]
for (const dir of ['guide', 'examples', 'api', 'reference']) {
  index.push('## ' + dir, '')
  for (const file of fs.readdirSync(path.join(DOCS, dir)).filter(f => f.endsWith('.md')).sort()) {
    const md = fs.readFileSync(path.join(DOCS, dir, file), 'utf8')
    const route = dir + '/' + file.slice(0, -3)
    const link = DOCS_URL + '/' + route
    assert(fs.existsSync(path.join(DIST, route + '.html')), route)
    index.push('- [' + (md.match(/^# (.+)/m)?.[1] || route) + '](' + link + ')')
    full.push(link, '', absolute(md), '')
  }
  index.push('')
}
for (const [file, lines] of [['llms.txt', index], ['llms-full.txt', full]])
  fs.writeFileSync(path.join(DIST, file), lines.join('\n'))
