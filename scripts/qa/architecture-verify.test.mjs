import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import {
  checkClientServerSecretBoundary,
  checkForYouIsolation,
  scanForLiveSecrets,
} from './architecture-verify.mjs'

test('architecture:verify is wired in package.json and architecture.cmd', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.scripts['architecture:verify'], 'node scripts/qa/architecture-verify.mjs')
  assert.equal(existsSync(new URL('../../architecture.cmd', import.meta.url)), true)
  const cmd = readFileSync(new URL('../../architecture.cmd', import.meta.url), 'utf8')
  assert.match(cmd, /npm run architecture:verify/)
})

test('real repository passes For You isolation, AI egress/SATUSEHAT boundary, and secret scan', () => {
  assert.deepEqual(checkForYouIsolation(), [])
  assert.deepEqual(checkClientServerSecretBoundary(), [])
  assert.deepEqual(scanForLiveSecrets(), [])
})

test('detectors fail closed on simulated For You clinical leak and secret leak', () => {
  const leak = checkForYouIsolation(['src/pages/social/Fake.tsx'], () => "fetch('/api/satusehat/encounter')")
  assert.ok(leak.length >= 1)
  const secret = scanForLiveSecrets(['src/fake.ts'], () => "const k = 'sk-ant-api03-livekey1234567890'")
  assert.ok(secret.length >= 1)
})
