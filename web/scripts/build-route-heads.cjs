const fs = require('node:fs')
const path = require('node:path')
const config = require('../site.routes.json')
const { renderHead } = require('./site-seo.cjs')
const dist = path.resolve(__dirname, '../dist')
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')

// /404.html keeps the homepage canonical but is written with the "missing" copy.
const outputs = [
  ...config.routes.map(route => ({ route, file: path.join(dist, route.path.slice(1), 'index.html') })),
  { route: { path: '/', key: 'missing', index: false }, file: path.join(dist, '404.html') }
]

// Two pages with the same title or description are reported as duplicate pages by search engines.
// Fail the build instead of publishing them.
const seen = { title: new Map(), description: new Map() }
for (const { route, file } of outputs) {
  const result = renderHead(html, route)
  const title = result.match(/<title>([\s\S]*?)<\/title>/)?.[1]
  const description = result.match(/<meta name="description" content="([^"]*)"/)?.[1]
  if (!title?.trim() || !description?.trim()) throw new Error(`Missing title or description for ${route.path}`)
  for (const [label, value] of [['title', title], ['description', description]]) {
    const previous = seen[label].get(value)
    if (previous) throw new Error(`Duplicate ${label} for ${route.path} and ${previous}: ${value}`)
    seen[label].set(value, route.path)
  }
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, result)
}
