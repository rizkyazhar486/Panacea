import test from 'node:test'
import assert from 'node:assert/strict'
import { f2AuditExpectation, f2AuditRouteProblem, openF2AuditRoute } from './f2-audit-route.mjs'

const expected = f2AuditExpectation('http://localhost:5190/', '#/all-features', 'synthetic@example.test', 'synthetic-token')
const node = (options = {}) => ({
  getBoundingClientRect: () => ({ width: 40, height: 44 }),
  getAttribute: () => null, hidden: false, parentElement: null,
  querySelectorAll: () => [], querySelector: () => null,
  ...options,
})
function fixture({ url = expected.url, account = { email: expected.email, role: 'pasien' }, token = expected.token,
  marker = true, markerHidden = false, routeError = false, control = true, stagePresent = true, loading = false, login = false } = {}) {
  const stage = node()
  const primary = node({ parentElement: node({ hidden: markerHidden }) })
  const busy = node({ querySelector: () => ({ textContent: 'Loading page' }) })
  stage.querySelectorAll = s => s === expected.marker ? (marker ? [primary] : []) : s === '[role="status"][aria-busy="true"]' && loading ? [busy] : []
  const document = { querySelectorAll: s => ({
    '[data-route-error]': routeError ? [node()] : [],
    'input[type="email"][placeholder="nama@email.com"]': login ? [node()] : [],
    'button[aria-label="Menu akun dan keluar"]': control ? [node()] : [],
    'main.pmd-page-stage': stagePresent ? [stage] : [],
  })[s] ?? [] }
  const values = { 'panaceamed.session.v1': JSON.stringify({ account }), 'pmd-token': token }
  return { location: { href: url }, document, localStorage: { getItem: k => values[k] }, getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) }
}
test('intentional alias resolves to exact canonical route', () => {
  assert.equal(expected.url, 'http://localhost:5190/#/semua-fitur')
  assert.equal(f2AuditRouteProblem(expected, fixture()), null)
  assert.throws(() => f2AuditExpectation('http://localhost:5190/', '#/unknown', expected.email, expected.token), /no readiness contract/)
  assert.throws(() => f2AuditExpectation('http://localhost:5190/', '#/', expected.email, ''), /login unavailable/)
})
for (const [name, changes, reason] of [
  ['wrong hash', { url: 'http://localhost:5190/#/' }, 'unexpected route'],
  ['login shell', { login: true }, 'error or login screen'],
  ['error shell', { routeError: true }, 'error or login screen'],
  ['wrong account', { account: { email: 'another@example.test', role: 'pasien' } }, 'synthetic account mismatch'],
  ['missing session', { account: null }, 'synthetic account mismatch'],
  ['wrong token', { token: 'different' }, 'synthetic account mismatch'],
  ['missing account control', { control: false }, 'account control missing'],
  ['missing stage', { stagePresent: false }, 'page stage missing'],
  ['loading stage', { loading: true }, 'route still loading'],
  ['shell-only wrong content', { marker: false }, 'intended route marker missing'],
  ['marker hidden under ancestor', { markerHidden: true }, 'intended route marker missing'],
]) test(name, () => assert.equal(f2AuditRouteProblem(expected, fixture(changes)), reason))
test('same-document navigation is valid but state loss during settle is rejected', async () => {
  let reads = 0
  const page = {
    url: () => 'http://localhost:5190/#/',
    goto: async () => null,
    evaluate: async (fn, exp) => fn(exp, fixture(++reads === 1 ? {} : { marker: false })),
    waitForTimeout: async () => {},
  }
  await assert.rejects(openF2AuditRoute(page, 'http://localhost:5190/', '#/all-features', expected.email, expected.token, 1), /readiness lost before measurement/)
})
test('failed document navigation is not measurement evidence', async () => {
  const page = { url: () => 'about:blank', goto: async () => ({ ok: () => false }) }
  await assert.rejects(openF2AuditRoute(page, 'http://localhost:5190/', '#/all-features', expected.email, expected.token, 1), /document navigation failed/)
})
