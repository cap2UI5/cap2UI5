import { defineConfig } from 'vitepress'
import { DOCS_BASE, DOCS_URL, SITE_LINK, sitePath } from '../../scripts/site.mjs'

// Where the site is served is not written here: scripts/site.mjs reads
// SITE_BASE (the path of the whole published site, "/" by default) and
// SITE_ORIGIN from the environment. This documentation is at <SITE_BASE>docs/,
// the landing page at <SITE_BASE>, the samples gallery at <SITE_BASE>samples/
// - the repository's scripts/build-site.mjs puts the three together.
//
// Link previews (LinkedIn, Slack, WhatsApp, X) only accept ABSOLUTE urls in
// og:image — a relative "/docs/logo.jpeg" is silently dropped and the preview
// falls back to the grey placeholder card. Hence DOCS_URL.
const OG_IMAGE = `${DOCS_URL}/logo.jpeg`

// A link from the navigation to another part of the same site. VitePress
// puts `base` in front of every path that starts with "/", so a path outside
// the documentation is written relative to it: "/../samples/" becomes
// "<SITE_BASE>docs/../samples/", which a browser asks for as
// "<SITE_BASE>samples/". `target: '_self'` keeps VitePress' router, which
// knows only the documentation's pages, from answering it with a 404.
const outside = (text, path) => ({ text, link: '/../' + path, target: '_self' })

/** `[the gallery](site:samples/)` in a page: a link to the published site
 *  outside the documentation, resolved against SITE_BASE here. verify-refs
 *  refuses the host name written out, so this is the only way to link there. */
function siteLinks(md) {
  const link = md.renderer.rules.link_open
  md.renderer.rules.link_open = (tokens, idx, options, env, self) => {
    const token = tokens[idx]
    const href = token.attrGet('href')
    if (!href || !SITE_LINK.test(href)) return link(tokens, idx, options, env, self)
    token.attrSet('href', sitePath(href))
    token.attrSet('target', '_self')
    return self.renderToken(tokens, idx, options)
  }
}

export default defineConfig({
  title: 'cap2UI5',
  description: 'Bringing the abap2UI5 concept to CAP / Node.js — server-driven UI5 apps written in pure JavaScript',
  lang: 'en-US',
  base: DOCS_BASE,
  cleanUrls: true,
  lastUpdated: true,

  // Absolute URLs in sitemap.xml — a search engine reads the file from the
  // deployed origin, so a relative base is not enough to name a page.
  sitemap: {
    hostname: `${DOCS_URL}/`
  },

  ignoreDeadLinks: [
    /^https?:\/\/localhost/,
    /\/LICENSE$/
  ],

  markdown: {
    languageAlias: {
      cds: 'js'
    },
    config: siteLinks
  },

  head: [
    ['link', { rel: 'icon', type: 'image/jpeg', href: `${DOCS_BASE}logo.jpeg` }],
    ['link', { rel: 'apple-touch-icon', href: `${DOCS_BASE}logo.jpeg` }],
    ['meta', { name: 'theme-color', content: '#d03c4a' }],
    ['meta', { property: 'og:type', content: 'website' }],
    ['meta', { property: 'og:site_name', content: 'cap2UI5' }],
    ['meta', { property: 'og:url', content: `${DOCS_URL}/` }],
    ['meta', { property: 'og:title', content: 'cap2UI5 — Server-driven UI5 for CAP' }],
    ['meta', { property: 'og:description', content: 'Build full UI5 applications from your CAP backend in JavaScript — no separate frontend project, no XML hand-crafting.' }],
    ['meta', { property: 'og:image', content: OG_IMAGE }],
    ['meta', { property: 'og:image:type', content: 'image/jpeg' }],
    // The logo is square (790x790), so the preview is a thumbnail card, not a
    // wide banner — declaring the real size is what keeps it from being
    // cropped. A 1200x630 banner would earn the large card; there is none yet.
    ['meta', { property: 'og:image:width', content: '790' }],
    ['meta', { property: 'og:image:height', content: '790' }],
    ['meta', { property: 'og:image:alt', content: 'cap2UI5 — server-driven UI5 for CAP' }],
    ['meta', { name: 'twitter:card', content: 'summary' }],
    ['meta', { name: 'twitter:image', content: OG_IMAGE }]
  ],

  themeConfig: {
    siteTitle: 'cap2UI5',

    nav: [
      { text: 'Guide', items: [
        { text: 'For developers', link: '/guide/getting-started' },
        { text: 'For managers', link: '/guide/managers' },
        { text: 'For architects', link: '/guide/architects' },
        { text: 'Versions', link: '/guide/versions' }
      ] },
      { text: 'Examples', link: '/examples/hello-world' },
      { text: 'API', link: '/api/client' },
      { text: 'Reference', link: '/reference/architecture' },
      outside('Samples', 'samples/'),
      {
        text: 'More',
        items: [
          outside('Project home', ''),
          outside('ABAP migration', 'samples/migrate.html'),
          { text: 'GitHub (cap2UI5)',     link: 'https://github.com/cap2UI5/cap2UI5' },
          { text: 'abap2UI5',             link: 'https://github.com/abap2UI5/abap2UI5' }
        ]
      }
    ],

    sidebar: {
      '/guide/': [
        {
          text: 'Getting Started',
          items: [
            { text: 'What is cap2UI5?',            link: '/guide/what-is-cap2ui5' },
            { text: 'Why cap2UI5?',                link: '/guide/why-cap2ui5' },
            { text: 'Quickstart',                  link: '/guide/getting-started' },
            { text: 'TypeScript',                  link: '/guide/typescript' },
            { text: 'Project Structure',           link: '/guide/project-structure' },
            { text: 'From example to deployment',  link: '/guide/delivery' },
            { text: 'Versions',                    link: '/guide/versions' },
            { text: 'Upgrade to 0.12',             link: '/guide/upgrade-012' },
            { text: 'For managers',                link: '/guide/managers' },
            { text: 'For architects',              link: '/guide/architects' },
            { text: 'Choose a UI approach',        link: '/guide/choose' }
          ]
        },
        {
          text: 'Concepts',
          items: [
            { text: 'App Lifecycle',        link: '/guide/lifecycle' },
            { text: 'Views',                link: '/guide/views' },
            { text: 'Data Binding',         link: '/guide/data-binding' },
            { text: 'Events',               link: '/guide/events' },
            { text: 'Navigation',           link: '/guide/navigation' },
            { text: 'Persistence & Sessions', link: '/guide/persistence' },
            { text: 'Popups & Toasts',      link: '/guide/popups' }
          ]
        },
        {
          text: 'Working With It',
          items: [
            { text: 'Developer Tools',      link: '/guide/devtools' },
            { text: 'The User Exit',        link: '/guide/user-exit' },
            { text: 'Agents (MCP)',         link: '/guide/agents' },
            { text: 'Troubleshooting',      link: '/guide/troubleshooting' }
          ]
        },
        {
          text: 'Comparison',
          items: [
            { text: 'cap2UI5 vs. Fiori Elements', link: '/guide/vs-fiori-elements' },
            { text: 'cap2UI5 vs. abap2UI5',       link: '/guide/vs-abap2ui5' },
            { text: 'Migrating from abap2UI5',    link: '/guide/migration-from-abap2ui5' }
          ]
        },
        {
          text: 'Background',
          items: [
            { text: 'Where cap2UI5 Comes From',   link: '/guide/where-it-comes-from' },
            { text: 'The Ecosystem',              link: '/guide/ecosystem' },
            { text: 'Roadmap',                    link: '/guide/roadmap' }
          ]
        }
      ],

      '/examples/': [
        {
          text: 'Examples',
          items: [
            { text: 'Hello World',          link: '/examples/hello-world' },
            { text: 'Selection Screen',     link: '/examples/selection-screen' },
            { text: 'List & Detail',        link: '/examples/list' },
            { text: 'External OData Call',  link: '/examples/external-odata' },
            { text: 'Static XML View',      link: '/examples/static-xml-view' }
          ]
        }
      ],

      '/api/': [
        {
          text: 'API Reference',
          items: [
            { text: 'client — z2ui5_if_client', link: '/api/client' },
            { text: 'Plugin API signatures', link: '/api/generated' },
            { text: 'App Interface',        link: '/api/app-interface' }
          ]
        }
      ],

      '/reference/': [
        {
          text: 'Reference',
          items: [
            { text: 'Architecture',         link: '/reference/architecture' },
            { text: 'HTTP Protocol',        link: '/reference/protocol' },
            { text: 'Database Model',       link: '/reference/database' },
            { text: 'Configuration',        link: '/reference/configuration' },
            { text: 'Deployment',           link: '/reference/deployment' }
          ]
        }
      ]
    },

    socialLinks: [
      { icon: 'github', link: 'https://github.com/cap2UI5/cap2UI5' }
    ],

    footer: {
      message: 'Released under the MIT License.',
      copyright: 'Copyright © 2026 cap2UI5 contributors'
    },

    search: {
      provider: 'local'
    },

    editLink: {
      pattern: 'https://github.com/cap2UI5/cap2UI5/edit/main/site/docs/:path',
      text: 'Edit this page on GitHub'
    }
  }
})
