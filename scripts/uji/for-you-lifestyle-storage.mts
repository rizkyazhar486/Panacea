import assert from 'node:assert/strict'
import test from 'node:test'
import { BUDGET_KEY, SCORE_KEY, sanitizeBudget, sanitizeScore, scopedLifestyleAccount } from '../../src/pages/social/forYouLifestyleStorage.ts'
import { readToolkitStorage, writeToolkitStorage } from '../../src/domains/personal-health/adapters/toolkitStorage.ts'
import { bindPersonalHealthAccount, parsePersonalHealthStorageScope } from '../../src/shared/kernel/personalHealthStorageScope.ts'

test('lifestyle account changes isolate budget/score and preserve unowned device text', () => {
  const memory = new Map<string, string>([[BUDGET_KEY, 'synthetic old note'], [SCORE_KEY, '17']])
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (key: string) => memory.get(key) ?? null, setItem: (key: string, value: string) => memory.set(key, value) } })
  const session = (id: string) => {
    const account = { id, patientId: 'self-' + id }
    const raw = JSON.stringify({ account, loginAt: Date.now() })
    memory.set('panaceamed.session.v1', raw)
    bindPersonalHealthAccount(account)
    const remembered = parsePersonalHealthStorageScope(raw, Date.now())
    const scope = scopedLifestyleAccount(remembered, account)
    assert.ok(scope)
    return { scope, account, remembered }
  }
  try {
    const a = session('synthetic-a')
    assert.equal(readToolkitStorage(BUDGET_KEY, a.scope, sanitizeBudget), '')
    assert.equal(readToolkitStorage(SCORE_KEY, a.scope, sanitizeScore), null)
    assert.ok(writeToolkitStorage(BUDGET_KEY, a.scope, 'synthetic note A'))
    assert.ok(writeToolkitStorage(SCORE_KEY, a.scope, 0))
    for (const invalid of [NaN, Infinity, -Infinity, -1, 101, '72', null]) {
      assert.equal(sanitizeScore(invalid), null)
    }
    const b = session('synthetic-b')
    assert.equal(readToolkitStorage(BUDGET_KEY, a.scope, sanitizeBudget), '')
    assert.equal(readToolkitStorage(SCORE_KEY, a.scope, sanitizeScore), null)
    assert.equal(writeToolkitStorage(BUDGET_KEY, a.scope, 'synthetic stale note'), false)
    assert.equal(writeToolkitStorage(SCORE_KEY, a.scope, 42), false)
    assert.equal(scopedLifestyleAccount(b.remembered, a.account), null)
    assert.equal(readToolkitStorage(BUDGET_KEY, b.scope, sanitizeBudget), '')
    assert.equal(readToolkitStorage(SCORE_KEY, b.scope, sanitizeScore), null)
    assert.ok(writeToolkitStorage(BUDGET_KEY, b.scope, 'synthetic note B'))
    assert.ok(writeToolkitStorage(SCORE_KEY, b.scope, 100))
    const again = session('synthetic-a')
    assert.equal(readToolkitStorage(BUDGET_KEY, again.scope, sanitizeBudget), 'synthetic note A')
    assert.equal(readToolkitStorage(SCORE_KEY, again.scope, sanitizeScore), 0)
    assert.ok(writeToolkitStorage(BUDGET_KEY, again.scope, ''))
    assert.equal(readToolkitStorage(BUDGET_KEY, again.scope, sanitizeBudget), '')
    const bAgain = session('synthetic-b')
    assert.equal(readToolkitStorage(BUDGET_KEY, bAgain.scope, sanitizeBudget), 'synthetic note B')
    assert.equal(readToolkitStorage(SCORE_KEY, bAgain.scope, sanitizeScore), 100)
    assert.equal(memory.get(BUDGET_KEY), 'synthetic old note')
    assert.equal(memory.get(SCORE_KEY), '17')
  } finally {
    bindPersonalHealthAccount(undefined)
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  }
})
