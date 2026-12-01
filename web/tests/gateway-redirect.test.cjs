const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { backendGateway, clientOnly } = require('./backend-contract.cjs')

test('apex redirects on HTTP and preserves the request method and body on HTTPS', { skip: clientOnly }, () => {
  const nginx = readFileSync(backendGateway, 'utf8')
  const servers = nginx.split(/^server\s*\{/m).slice(1)
  const http = servers.find(server => /^\s*listen 80;/m.test(server))
  const https = servers.find(server => /^\s*listen 443 ssl;/m.test(server)
    && /^\s*server_name chatlite\.xin;/m.test(server))
  assert.ok(http, 'HTTP redirect server exists')
  assert.ok(https, 'bare-domain HTTPS server exists')
  assert.match(http, /if \(\$apex_redirect = 1\) \{ return 301 https:\/\/www\.chatlite\.xin\$request_uri; \}/)
  assert.match(https, /location \/ \{\s*return 308 https:\/\/www\.chatlite\.xin\$request_uri;/)
  assert.match(nginx, /map "\$host\$request_uri" \$apex_redirect/)
  for (const prefix of ['baidu_verify_', '\\.well-known/acme-challenge/']) {
    assert.ok(nginx.includes('"~^chatlite\\.xin/' + prefix + '" 0;'), prefix + ' is exempt on HTTP')
  }
  assert.match(https, /location \^~ \/\.well-known\/acme-challenge\/ \{/)
})
