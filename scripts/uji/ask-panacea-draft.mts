import assert from 'node:assert/strict'
import test from 'node:test'
import { askDraftScope, createAskDraftBuffer, matchesAskDraftSession } from '../../src/shared/hooks/askPanaceaDraft.ts'
const account = { id: 'synthetic-user', loggedAt: '2026-12-25T00:00:00Z', role: 'pasien', patientId: 'synthetic-self' }
const self = askDraftScope(account, account.patientId, true)!
test('explicit self context is required for the lifestyle form, clinical context may select its current patient', () => {
  assert.ok(self)
  assert.equal(askDraftScope(null, account.patientId, true), null)
  assert.equal(askDraftScope(account, undefined, true), null)
  assert.equal(askDraftScope(account, 'none'), null)
  assert.equal(askDraftScope(account, 'synthetic-other', true), null)
  assert.ok(askDraftScope(account, 'synthetic-other'))
})
test('normal one-shot local transfer, with no retained draft after use', () => {
  const b = createAskDraftBuffer(() => 100, () => 'synthetic-nonce')
  try {
    const id = b.begin(self, '  example question  ')
    assert.equal(id, 'synthetic-nonce')
    assert.equal(b.take(self, id), 'example question')
    assert.equal(b.take(self, id), null)
  } finally { b.clear() }
})
test('blank or missing context never starts a transfer', () => {
  const b = createAskDraftBuffer()
  try { assert.equal(b.begin(null, 'example'), null); assert.equal(b.begin(self, ' '), null) }
  finally { b.clear() }
})
test('new session or patient scope is not interchangeable', () => {
  const b = createAskDraftBuffer(() => 100, () => 'synthetic-nonce')
  try {
    for (const next of [askDraftScope({...account, loggedAt:'2026-12-26T00:00:00Z'}, account.patientId), askDraftScope(account, 'synthetic-other')]) {
      const id = b.begin(self, 'example')
      b.discardForScope(next)
      assert.equal(b.take(self, id), null)
    }
  } finally { b.clear() }
})
test('expired transfer is discarded rather than restored', () => {
  let now = 0
  const b = createAskDraftBuffer(() => now, () => 'synthetic-nonce')
  try { const id = b.begin(self, 'example'); now = 120000; assert.equal(b.take(self, id), null) }
  finally { b.clear() }
})

test('remembered session continuity must match the current mounted subject and login context', () => {
  const raw = JSON.stringify({ account, loginAt: 100 })
  assert.equal(matchesAskDraftSession(self, raw, 100), true)
  assert.equal(matchesAskDraftSession(self, null, 100), false)
  assert.equal(matchesAskDraftSession(self, raw, 100 + 8 * 86400000), false)
  const later = JSON.stringify({ account: {...account, loggedAt: '2026-12-26T00:00:00Z'}, loginAt: 100 })
  assert.equal(matchesAskDraftSession(self, later, 100), false)
})
