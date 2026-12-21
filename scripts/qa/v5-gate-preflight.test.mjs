import assert from 'node:assert/strict'
import test from 'node:test'
import {
  auditExternalGates,
  evaluateLiveSnapshot,
  runPreflight,
  V5_DEVICE_AND_COMMERCIAL_GATES,
} from '../ops/v5-gate-preflight.mjs'

test('auditExternalGates finds every prepared artifact referenced by EXTERNAL_GATES.md', () => {
  const audit = auditExternalGates()
  assert.ok(audit.totalExternalGates >= 14, `expected >=14 external gates, got ${audit.totalExternalGates}`)
  assert.deepEqual(audit.missingArtifacts, [], `missing artifacts: ${audit.missingArtifacts.join(', ')}`)
  assert.ok(audit.deferredCount > 0)
  for (const g of V5_DEVICE_AND_COMMERCIAL_GATES) {
    assert.match(g.status, /^PENDING_/, `${g.id} must remain PENDING_* until real human/device proof exists`)
  }
})

test('evaluateLiveSnapshot detects parity cleanly when apex, www, and backend are healthy', () => {
  const sha = '2aecb7272c212b72842490241468f9ccbdaa9836'
  const out = evaluateLiveSnapshot({
    apex: { ok: true, status: 200, data: { commitSha: sha, dirty: false } },
    www: { ok: true, status: 200, data: { commitSha: sha, dirty: false } },
    backend: { ok: true, status: 200, data: { ok: true, build: { commit: sha }, penyimpanan: 'mongo', penyimpananSehat: true, http: { s5xx: 0 } } },
  }, sha, sha)
  assert.deepEqual(out.problems, [])
  assert.deepEqual(out.matchesTarget, { apex: true, www: true, backend: true })
})

test('evaluateLiveSnapshot fails closed on apex/www drift, unhealthy storage, or 5xx errors', () => {
  const out = evaluateLiveSnapshot({
    apex: { ok: true, status: 200, data: { commitSha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', dirty: false } },
    www: { ok: true, status: 200, data: { commitSha: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb', dirty: false } },
    backend: { ok: true, status: 200, data: { build: { commit: 'cccccccccccccccccccccccccccccccccccccccc' }, penyimpanan: 'mongo', penyimpananSehat: false, http: { s5xx: 2 } } },
  })
  assert.ok(out.problems.some((p) => /SHA mismatch/.test(p)))
  assert.ok(out.problems.some((p) => /penyimpananSehat=false/.test(p)))
  assert.ok(out.problems.some((p) => /s5xx=2/.test(p)))
})

test('a stale frontend or malformed backend cannot yield exit zero', async (t) => {
  const old = 'a'.repeat(40)
  const wanted = 'b'.repeat(40)
  const backend = 'c'.repeat(40)
  const marker = (sha) => ({ commitSha: sha, dirty: false })
  const healthy = { ok: true, build: { commit: backend }, penyimpanan: 'mongo', penyimpananSehat: true, http: { s5xx: 0 } }
  let front = old
  let health = healthy
  t.mock.method(console, 'log', () => {})
  t.mock.method(globalThis, 'fetch', async (url) => Response.json(url.endsWith('/api/health') ? health : marker(front)))
  const check = () => runPreflight(['--target', wanted, '--backend-target', backend, '--json'])
  const stale = await check()
  assert.equal(stale.exitCode, 1)
  assert.deepEqual(stale.live.matchesTarget, { apex: false, www: false, backend: true })
  front = wanted
  health = { ok: true }
  const malformed = await check()
  assert.equal(malformed.exitCode, 1)
  assert.ok(malformed.live.problems.some((p) => /schema/.test(p)))
  health = healthy
  assert.equal((await check()).exitCode, 0)
  assert.equal((await runPreflight(['--target', wanted, '--backend-target', old])).exitCode, 1)
  await assert.rejects(runPreflight(['--target']), /full commit SHA/)
  await assert.rejects(runPreflight(['--offline', '--target', wanted]), /live check/)
})
