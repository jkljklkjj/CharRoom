const fs = require('node:fs');
const path = require('node:path');
const { sitemap } = require('./site-seo.cjs');
const { baseUrl } = require('../site.routes.json');
const { resourceCatalog, catalogPaths } = require('./resource-catalog.cjs');
const root = path.resolve(__dirname, '..');
const publicDir = path.join(root, 'public');
fs.mkdirSync(path.join(publicDir, 'proto'), { recursive: true });
for (const name of ['message.proto', 'agent_stream.proto']) {
  fs.copyFileSync(path.join(root, 'src/proto', name), path.join(publicDir, 'proto', name));
}
// Omit lastmod when there is no reliable content revision; rebuilding is not a content edit.
fs.writeFileSync(path.join(publicDir, 'sitemap.xml'), sitemap());
// Only the product landing, features and FAQ should be indexed. Private entries keep their
// noindex meta as a fallback for direct links, but stay out of the crawl set so an audit does
// not count thin login/console shells; query strings never identify a separate page.
fs.writeFileSync(path.join(publicDir, 'robots.txt'), ['User-agent: *', 'Allow: /',
  'Disallow: /app', 'Disallow: /verify', 'Disallow: /reset', 'Disallow: /admin', 'Disallow: /copilot',
  'Disallow: /compare', 'Disallow: /docs/', 'Disallow: /embed-demo.html', 'Disallow: /baidu_verify_',
  'Disallow: /*?', `Sitemap: ${baseUrl}/sitemap.xml`, ''].join('\n'));
const catalog = JSON.stringify(resourceCatalog(), null, 2) + '\n';
for (const uri of catalogPaths) {
  const file = path.join(publicDir, uri.slice(1));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, catalog);
}
console.log(`Generated sitemap.xml, robots.txt and ARD catalogs for ${baseUrl}`);
