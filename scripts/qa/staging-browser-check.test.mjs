import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { guardStagingRoute, newBoundaryCounts, stagingBrowserOrigins } from './staging-browser-check.mjs'

const front = 'https://stage.example.test'
const api = 'https://api-stage.example.test'
const origins = { frontend: front, backend: api }
function routeFixture({ url = front + '/', method = 'GET', type = 'document', nav = true, status = 200, throws = false } = {}) {
  const calls = []
  const response = { status: () => status }
  return { calls, route: {
    request: () => ({ url: () => url, method: () => method, resourceType: () => type, isNavigationRequest: () => nav }),
    fetch: async opts => { calls.push(['fetch', opts]); if (throws) throw new Error('synthetic private'); return response },
    fulfill: async opts => { calls.push(['fulfill', opts.response === response]) },
    abort: async () => { calls.push(['abort']) },
  } }
}

test('staging accepts its exact anonymous frontend and API origins', async () => {
  for (const input of [{}, { url: api + '/api/health', nav: false, type: 'fetch' }]) {
    const { route, calls } = routeFixture(input)
    const counts = newBoundaryCounts()
    await guardStagingRoute(route, origins, counts)
    assert.deepEqual(calls, [['fetch', { maxRedirects: 0, timeout: 20000 }], ['fulfill', true]])
    assert.equal(counts.blocking, 0)
  }
})

test('staging never forwards redirects, prohibited navigation or private writes', async () => {
  for (const [input, expectedFetches] of [
    [{ url: 'https://other.example.test/', type: 'document' }, 0],
    [{ url: api + '/', type: 'document' }, 0],
    [{ url: 'https://other.example.test/data', type: 'fetch', nav: false }, 0],
    [{ method: 'POST', type: 'fetch', nav: false }, 0],
    [{ status: 302 }, 1],
    [{ throws: true }, 1],
  ]) {
    const { route, calls } = routeFixture(input)
    const counts = newBoundaryCounts()
    await guardStagingRoute(route, origins, counts)
    assert.equal(calls.filter(c => c[0] === 'fetch').length, expectedFetches)
    assert.deepEqual(calls.at(-1), ['abort'])
    assert.equal(counts.blocking, 1)
    assert.doesNotMatch(JSON.stringify(counts), /other\.example|synthetic private/)
  }
})

test('external nonessential media is blocked without forwarding a request or treating it as a successful resource', async () => {
  const { route, calls } = routeFixture({ url: 'https://media.example.test/image.png', nav: false, type: 'image' })
  const counts = newBoundaryCounts()
  await guardStagingRoute(route, origins, counts)
  assert.deepEqual(calls, [['abort']])
  assert.equal(counts.external, 1)
  assert.equal(counts.blocking, 0)
})

test('browser uses the same validated staging config; no implicit production fallback', () => {
  assert.deepEqual(stagingBrowserOrigins({ PROD_URL: front, PROD_API_URL: api }), origins)
  for (const values of [{}, { PROD_URL: front, PROD_API_URL: 'https://panaceamed-backend.onrender.com' }]) assert.equal(stagingBrowserOrigins(values), null)
})

test('staging dispatch invokes the isolated anonymous browser, retains strict revision gates and stores only its own evidence', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/staging-gate.yml', import.meta.url), 'utf8')
  assert.match(workflow, /run: node scripts\/qa\/staging-browser-check\.mjs/)
  assert.doesNotMatch(workflow, /run: node scripts\/qa\/production-browser-check\.mjs|BODY_SESSION/)
  assert.match(workflow, /OUT: staging-check/)
  assert.match(workflow, /run: node scripts\/qa\/staging-browser-boundary\.fixture\.mjs/)
})
