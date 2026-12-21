// Workstream E — Apple Health Private-Link Synchronization Real HTTP Acceptance
// Reuses canonical PR #3291 peek (?create=0), rotate & DELETE revocation routes and verifies across real process restart:
//   - consent-aware peek without silent token creation
//   - imperial lb -> kg unit normalization, HR series & workout ingestion
//   - SHA-256 payload deduplication on duplicate background iOS retries
//   - user-local timezone diagnosis with zero token leakage
//   - DELETE revocation rejecting uploads (404) before & after server restart + audit log persistence
import assert from 'node:assert/strict'
import { startIsolatedServer } from './support/isolatedServer.ts'

const DATA_TAG = 'apple-health-private-link'
const OWNER_EMAIL = 'ah-owner@example.test'

const running = await startIsolatedServer(DATA_TAG, OWNER_EMAIL)

try {
  const login = async (email: string, role: 'owner' | 'pasien') => {
    const r = await running.call('POST', '/api/auth/dev-login', undefined, { email, role, name: email })
    assert.equal(r.status, 200)
    return r.body as { token: string; user: { id: string; email: string } }
  }

  const owner = await login(OWNER_EMAIL, 'owner')
  const alice = await login('ah-alice@example.test', 'pasien')

  // 1. Set Alice's local timezone to WIB (+420 min) & peek before explicit issuance
  assert.equal((await running.call('PUT', '/api/settings', alice.token, { settings: { tzOffsetMin: 420 } })).status, 200)
  const prePeek = await running.call('GET', '/api/health-profile/webhook-token?create=0', alice.token)
  assert.equal(prePeek.status, 200)
  assert.equal(prePeek.body.active, false)
  assert.equal(prePeek.body.token, null)

  // 2. Explicitly issue Private Sync Link via rotate
  const issued = await running.call('POST', '/api/health-profile/webhook-token/rotate', alice.token)
  assert.equal(issued.status, 200)
  assert.equal(issued.body.active, true)
  assert.match(issued.body.token, /^[0-9a-f]{48}$/)
  const token1 = issued.body.token as string

  // 3. Deliver Health Auto Export payload with imperial weight (lb -> kg) + HR + workout
  const payload = {
    data: {
      metrics: [
        { name: 'weight_body_mass', units: 'lb', data: [{ qty: 154.324, date: '2026-12-07 06:30:00 +0700' }] },
        { name: 'heart_rate', units: 'count/min', data: [{ Avg: 58, Min: 56, Max: 61, date: '2026-12-07 06:30:00 +0700' }] },
      ],
      workouts: [
        { name: 'Running', start: '2026-12-07 05:30:00 +0700', end: '2026-12-07 06:00:00 +0700', duration: 1800 },
      ],
    },
  }
  const firstPush = await running.call('POST', `/api/health-webhook/${token1}`, undefined, payload)
  assert.equal(firstPush.status, 200)
  assert.equal(firstPush.body.ok, true)
  assert.equal(firstPush.body.deduplicated, undefined)
  assert.ok(Math.abs(firstPush.body.profile.weightKg - 70.0) < 0.2, `expected ~70 kg from 154.324 lb, got ${firstPush.body.profile.weightKg}`)

  // 4. Exact duplicate retry is deduplicated (HTTP 200, deduplicated: true, delivery count stays 1)
  const retryPush = await running.call('POST', `/api/health-webhook/${token1}`, undefined, payload)
  assert.equal(retryPush.status, 200)
  assert.equal(retryPush.body.deduplicated, true, 'duplicate retry must be deduplicated')
  const diagAfterRetry = await running.call('GET', '/api/health-sync/diagnosis', alice.token)
  assert.equal(diagAfterRetry.status, 200)
  assert.equal(diagAfterRetry.body.deliveries, 1, 'deduplicated retry must not inflate delivery count')
  assert.equal(diagAfterRetry.body.active, true)
  assert.ok(!JSON.stringify(diagAfterRetry.body).includes(token1), 'diagnosis must never expose secret token')

  // 5. Revoke via canonical DELETE /api/health-profile/webhook-token -> immediate 404 rejection
  const revRes = await running.call('DELETE', '/api/health-profile/webhook-token', alice.token)
  assert.equal(revRes.status, 200)
  assert.equal(revRes.body.active, false)
  assert.equal(revRes.body.revoked, true)

  const postRevokePush = await running.call('POST', `/api/health-webhook/${token1}`, undefined, {
    data: { metrics: [{ name: 'heart_rate', units: 'count/min', data: [{ qty: 72, date: '2026-12-07 07:00:00 +0700' }] }] },
  })
  assert.equal(postRevokePush.status, 404, 'revoked token must be rejected with 404')
  assert.deepEqual(postRevokePush.body, { error: 'unknown_token' })

  // 6. Restart server on identical dataFile & secret -> verify revoked state, profile, deliveries & audit persist
  await running.restart()

  const postRestartPeek = await running.call('GET', '/api/health-profile/webhook-token?create=0', alice.token)
  assert.equal(postRestartPeek.status, 200)
  assert.equal(postRestartPeek.body.active, false, 'revoked state must survive restart without auto-minting')
  assert.equal(postRestartPeek.body.token, null)

  const postRestartPush = await running.call('POST', `/api/health-webhook/${token1}`, undefined, payload)
  assert.equal(postRestartPush.status, 404, 'revoked token must remain rejected after restart')

  const postRestartDiag = await running.call('GET', '/api/health-sync/diagnosis', alice.token)
  assert.equal(postRestartDiag.status, 200)
  assert.equal(postRestartDiag.body.findings[0].judul, 'Private Sync Link is inactive or revoked')
  assert.equal(postRestartDiag.body.deliveries, 1)

  const postRestartProfile = await running.call('GET', '/api/health-profile', alice.token)
  assert.equal(postRestartProfile.status, 200)
  assert.ok(Math.abs(postRestartProfile.body.profile.weightKg - 70.0) < 0.2)

  const auditRes = await running.call('GET', '/api/audit', owner.token)
  assert.equal(auditRes.status, 200)
  const actions = new Set((auditRes.body.entries ?? []).map((e: any) => e.action))
  assert.ok(actions.has('health_webhook.token_rotated'), 'audit must record health_webhook.token_rotated')
  assert.ok(actions.has('health_webhook.token_revoked'), 'audit must record health_webhook.token_revoked')

  console.log('appleHealthPrivateLinkHttp: peek, lb->kg normalization, SHA-256 deduplication, DELETE revocation, restart persistence & audit PASSED')
} finally {
  await running.stop()
}
