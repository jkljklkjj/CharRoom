const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const config = require('../site.routes.json')
const { renderHead, sitemap } = require('../scripts/site-seo.cjs')
const html = fs.readFileSync(path.resolve(__dirname, '../index.html'), 'utf8')

test('every known application route has explicit initial SEO metadata', () => {
  const source = fs.readFileSync(path.resolve(__dirname, '../src/router/routes.ts'), 'utf8')
  const paths = [...source.matchAll(/path:\s*'([^']+)'/g)].map(match => match[1]).filter(p => !p.includes(':'))
  assert.deepEqual(config.routes.map(route => route.path).sort(), paths.sort())
})

test('static Nginx routes include account recovery and unknown URLs cannot fall back to the homepage', () => {
  for (const file of [path.resolve(__dirname, '../nginx.conf'), path.resolve(__dirname, '../../../chat-room/docker/nginx/nginx.conf.template')]) {
    const source = fs.readFileSync(file, 'utf8')
    assert.ok(source.includes('verify|reset|admin'))
    assert.ok(source.includes('try_files $uri/index.html =404;'))
    assert.ok(!/try_files[^;]*\/index\.html;/.test(source), 'unknown URLs must return a real 404')
    assert.ok(source.includes('internal;'))
  }
})

test('sitemap contains only public landing, features and FAQ with no fabricated modification date', () => {
  const xml = sitemap()
  assert.equal((xml.match(/<loc>/g) || []).length, 3)
  for (const route of config.routes) assert.equal(xml.includes(new URL(route.path, config.baseUrl).href + '</loc>'), route.index)
  assert.ok(!xml.includes('lastmod'))
})
test('each route has exactly one canonical, title, description and robots in initial HTML', () => {
  const titles = new Set()
  for (const route of config.routes) {
    const result = renderHead(html, route)
    assert.equal((result.match(/rel="canonical"/g) || []).length, 1)
    assert.ok(result.includes(`href="${new URL(route.path, config.baseUrl).href}"`))
    assert.equal((result.match(/name="robots"/g) || []).length, 1)
    assert.ok(result.includes(`content="${route.index ? 'index,follow,max-image-preview:large' : 'noindex,follow'}"`))
    const title = result.match(/<title>(.*?)<\/title>/)[1]
    assert.ok(title && !title.includes('undefined'))
    assert.ok(!titles.has(title)); titles.add(title)
    assert.equal(result.includes('id="site-schema"'), route.path === '/')
  }
})
test('all route metadata translations are present and nonempty', () => {
  for (const locale of ['zh-CN', 'en', 'ja']) {
    const messages = require(`../src/locales/${locale}.json`)
    for (const key of [...config.routes.map(route => route.key), 'missing']) {
      assert.ok(messages[`seo.${key}.title`]?.trim())
      assert.ok(messages[`seo.${key}.description`]?.trim())
    }
  }
})
test('structured data contains no unsupported search action or operating systems', () => {
  const data = JSON.parse(html.match(/<script id="site-schema"[^>]*>(.*?)<\/script>/s)[1])
  assert.equal(data['@type'], 'WebSite')
  assert.equal(data.url, new URL('/', config.baseUrl).href)
  assert.ok(!data.potentialAction)
  assert.ok(!html.includes('iOS'))
})


test('search icons use explicit raster declarations and ICO includes a 48px frame', async () => {
  const icons = [...html.matchAll(/<link rel="icon"[^>]*>/g)].map(match => match[0]);
  assert.equal(icons.length, 4);
  assert.ok(icons.every(icon => /type="image\/(?:png|x-icon)"/.test(icon)));
  assert.ok(icons.some(icon => icon.includes('sizes="48x48"') && icon.includes('/favicon-48x48.png')));
  const sharp = require('sharp');
  const image = await sharp(path.resolve(__dirname, '../public/favicon-48x48.png')).metadata();
  assert.equal(image.width, 48);
  assert.equal(image.height, 48);
  const ico = fs.readFileSync(path.resolve(__dirname, '../public/favicon.ico'));
  const sizes = Array.from({length: ico.readUInt16LE(4)}, (_, i) => [ico[6 + i * 16], ico[7 + i * 16]]);
  assert.ok(sizes.some(([width, height]) => width === 48 && height === 48));
});
