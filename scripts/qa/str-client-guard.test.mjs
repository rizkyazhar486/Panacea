import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

test('store.tsx verifyStr fails closed when backendEnabled and never writes server-owned strStatus', () => {
  const src = readFileSync(new URL('../../src/lib/store.tsx', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /api\.saveSettings\(\{\s*strStatus:\s*'verified'\s*\}\)/)
  assert.match(src, /verifyStr:\s*\(\)\s*=>\s*\{[\s\S]{0,260}if\s*\(backendEnabled\)\s*return/)
})
