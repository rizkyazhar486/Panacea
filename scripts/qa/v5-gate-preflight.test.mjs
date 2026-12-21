import assert from 'node:assert/strict'
import test from 'node:test'
import {
  auditExternalGates,
  evaluateLiveSnapshot,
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
    backend: { ok: true, status: 200, data: { build: { commit: sha }, penyimpanan: 'mongo', penyimpananSehat: true, http: { s5xx: 0 } } },
  }, sha)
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
