// Guard: the Cloudflare Workers static-assets site must keep sending baseline security headers,
// and must not reintroduce a _redirects file (it breaks the SPA fallback, Cloudflare error 100324).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'

export function parseHeadersFile(text) {
  const rules = new Map(); let current = null
  for (const raw of text.split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) { current = line.trim(); rules.set(current, new Map()); continue }
    if (!current) throw new Error('header line before any path rule')
    const i = line.indexOf(':'); if (i < 0) throw new Error(`malformed header line: ${line.trim()}`)
    rules.get(current).set(line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim())
  }
  return rules
}

const REQUIRED = {
  'x-content-type-options': /^nosniff$/i,
  'referrer-policy': /^(strict-origin-when-cross-origin|strict-origin|no-referrer|same-origin)$/i,
  'x-frame-options': /^(SAMEORIGIN|DENY)$/i,
  'content-security-policy': /frame-ancestors\s+('self'|'none')/i,
}

export function missingHeaders(rules) {
  const all = rules.get('/*')
  if (!all) return Object.keys(REQUIRED)
  return Object.entries(REQUIRED).filter(([k, re]) => !all.has(k) || !re.test(all.get(k))).map(([k]) => k)
}

test('public/_headers sends every baseline security header on /*', () => {
  assert.deepEqual(missingHeaders(parseHeadersFile(readFileSync('public/_headers', 'utf8'))), [])
})

test('the checker names a missing or weakened header (pairs with the check above)', () => {
  assert.deepEqual(missingHeaders(parseHeadersFile('/*\n  X-Content-Type-Options: nosniff\n')).sort(),
    ['content-security-policy', 'referrer-policy', 'x-frame-options'])
  assert.deepEqual(missingHeaders(parseHeadersFile("/*\n  X-Content-Type-Options: sniff\n  Referrer-Policy: unsafe-url\n  X-Frame-Options: ALLOWALL\n  Content-Security-Policy: default-src *\n")).sort(),
    ['content-security-policy', 'referrer-policy', 'x-content-type-options', 'x-frame-options'])
  assert.deepEqual(missingHeaders(parseHeadersFile('/other\n  X-Frame-Options: DENY\n')).length, 4)
  assert.throws(() => parseHeadersFile('  X-Frame-Options: DENY\n'), /before any path rule/)
})

test('no _redirects file is committed under public/ (Workers SPA fallback is in wrangler.toml)', () => {
  assert.equal(existsSync('public/_redirects'), false)
  assert.match(readFileSync('wrangler.toml', 'utf8'), /not_found_handling\s*=\s*"single-page-application"/)
})
