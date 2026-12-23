// E7: penanda rilis dan berkas tanpa hash harus diperiksa ulang di kedua host.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const edge = new Map<string, string>()
let route = ''
for (const line of readFileSync('public/_headers', 'utf8').split(/\r?\n/)) {
  if (line.startsWith('/')) route = line.trim()
  const policy = line.match(/^\s+Cache-Control:\s*(.+)$/i)
  if (policy) edge.set(route, policy[1])
}

const vercel = new Map<string, string>()
for (const rule of JSON.parse(readFileSync('vercel.json', 'utf8')).headers) {
  for (const { key, value } of rule.headers) {
    if (key.toLowerCase() === 'cache-control') vercel.set(rule.source, value)
  }
}

for (const [host, policies] of [['Cloudflare', edge], ['Vercel', vercel]] as const) {
  for (const path of ['/', '/index.html', '/sw.js', '/build.json', '/manifest.webmanifest',
    '/assets/Home.css', '/home-styles.css', '/nusantara/', '/nusantara/index.html', '/nusantara/sw.js']) {
    const directives = (policies.get(path) ?? '').toLowerCase().split(/,\s*/)
    assert.ok(directives.includes('no-cache') && directives.includes('must-revalidate'), host + ' ' + path)
    if (path === '/build.json' || path.endsWith('/sw.js')) {
      assert.ok(directives.includes('no-store'), host + ' ' + path)
    }
  }
}
console.log('release-cache: ok')
