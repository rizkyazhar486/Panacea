import assert from 'node:assert/strict'
import test from 'node:test'
import { collectPerfPageSample } from './perf-page-sample.mjs'
import { perfSampleProblem } from './perf-sample-coverage.mjs'

// Small DOM contract fixture, not a claim that Chromium has been exercised.
function node(text = '', children = {}, hidden = false) {
  return {
    textContent: text, hidden, parentElement: null,
    getBoundingClientRect: () => ({ width: 40, height: 20 }),
    getAttribute: () => null,
    querySelectorAll: (selector) => children[selector] ?? [],
    querySelector: (selector) => children[selector]?.[0] ?? null,
  }
}
const shell = 'button[aria-label="Menu akun dan keluar"]'
const stageKey = 'main.pmd-page-stage'
const hero = 'main[data-pmd-unclamped="true"][data-pmd-liquid="off"] h1'
const loading = '[role="status"][aria-busy="true"]'
const marker = {
  'beranda-pasien': 'nav[aria-label="Home sections"]',
  harian: 'button[aria-label="Previous day"]',
  chatbot: 'textarea[placeholder="Describe your symptoms or medical question…"]',
  'clinical-hub': 'main[aria-label="Clinical command surface"] section[aria-label="Ask and record"]',
  'health-data': '.pmd-health-profile-page button#hp-data-source[aria-label="Data Source"]',
}
function fixture(name = 'harian', { authenticated = name !== 'landing-anonim', ready = true, hidden = false, url, login = false, error = false, rootError = false, loadingRoute = false, loadingOther = false, wrongToken = false, role = 'pasien', wrongAccount = false } = {}) {
  const expected = { name, signedIn: name !== 'landing-anonim', url: 'http://localhost:5191/#/' + (['landing-anonim', 'beranda-pasien'].includes(name) ? '' : name), email: 'perf@example.com', token: 'synthetic-token' }
  const stageChildren = ready && marker[name] ? { [marker[name]]: [node('', {}, hidden)] } : {}
  if (loadingRoute || loadingOther) stageChildren[loading] = [node('', { '.sr-only': [node(loadingRoute ? 'Loading page' : 'Loading figures')] })]
  const stage = node('', stageChildren)
  const docChildren = authenticated ? { [shell]: [node()], [stageKey]: [stage] } : ready ? { [hero]: [node('One body.All your health data.', {}, hidden)] } : {}
  if (login) docChildren['input[type="email"][placeholder="nama@email.com"]'] = [node()]
  if (error) docChildren['[data-route-error]'] = [node()]
  if (rootError) docChildren['[role="alert"] h1'] = [node('Something went wrong')]
  const win = {
    document: node('', docChildren),
    location: { href: url ?? expected.url },
    localStorage: { getItem: (key) => !authenticated ? null
      : key === 'pmd-token' ? (wrongToken ? 'different-synthetic-token' : expected.token)
      : JSON.stringify({ account: { email: wrongAccount ? 'other@example.com' : expected.email, role } }) },
    getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
    performance: {
      getEntriesByType: (kind) => kind === 'navigation'
        ? [{ responseStart: 3, domContentLoadedEventEnd: 4, loadEventEnd: 5, encodedBodySize: 100 }]
        : [{ name: 'http://localhost/a.js', encodedBodySize: 200 }],
      getEntriesByName: () => [{ startTime: 9 }],
    },
    __perf: { lcp: 42, shifts: [], longTasks: [], observers: { 'layout-shift': true, longtask: true } },
  }
  return { expected, win }
}
function read(name, options) {
  const { expected, win } = fixture(name, options)
  return collectPerfPageSample(expected, win)
}
test('all six real route contracts accept their visible primary content in the intended session', () => {
  for (const name of ['landing-anonim', ...Object.keys(marker)]) {
    assert.deepEqual(read(name), {
      nav: { ttfb: 3, dcl: 4, load: 5, doc: 100 }, fcp: 9, requests: 2, bytesTotal: 300, bytesJs: 200,
      perf: { lcp: 42, shifts: [], longTasks: [], observers: { 'layout-shift': true, longtask: true } },
    })
  }
})
test('perfect-looking vitals are rejected on redirect, unexpected login/account, route error, loading shell or hidden marker', () => {
  // Original audit discarded route/auth/DOM identity entirely; these observed metrics would be
  // counted as a successful sample even when the wrong-route fixture supplied them.
  const legacyObservation = { lcpMs: 42, cls: 0, tbtMs: 0, observers: { 'layout-shift': true, longtask: true } }
  assert.equal(perfSampleProblem(legacyObservation), null, 'old evidence path accepts wrong route metrics')

  for (const options of [
    { url: 'http://localhost:5191/#/chatbot' }, { url: 'https://example.com/#/harian' },
    { authenticated: false }, { wrongToken: true }, { wrongAccount: true }, { role: 'dokter' },
    { ready: false }, { hidden: true }, { loadingRoute: true }, { error: true }, { rootError: true }, { login: true },
  ]) {
    const result = read('harian', options)
    assert.equal(typeof result.galat, 'string')
    assert.equal(perfSampleProblem(result), result.galat, 'existing evidence acceptance rejects diagnostic instead of aggregating fake metric')
    assert.equal(result.perf, undefined)
  }
  assert.ok(read('landing-anonim', { authenticated: true }).galat)
  assert.ok(read('landing-anonim', { ready: false }).galat)
  assert.equal(read('harian', { loadingOther: true }).galat, undefined, 'independent lazy figures do not invalidate the ready route')
})
test('metric snapshot happens before DOM measurement and no raw identity is emitted', () => {
  const { expected, win } = fixture()
  const order = []
  const original = win.performance.getEntriesByType
  win.performance.getEntriesByType = (name) => { order.push('metric'); return original(name) }
  const query = win.document.querySelectorAll
  win.document.querySelectorAll = (selector) => { order.push('dom'); return query(selector) }
  const out = collectPerfPageSample(expected, win)
  assert.deepEqual(order.slice(0, 3), ['metric', 'metric', 'dom'])
  assert.doesNotMatch(JSON.stringify(out), /perf@example\.com|synthetic-token/)
})
