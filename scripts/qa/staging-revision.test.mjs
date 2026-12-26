import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { verifyStagingRevision } from './staging-revision.mjs'

const SHA = 'a'.repeat(40)
const env = { STAGING_URL: 'https://stage.example.test', STAGING_API_URL: 'https://api-stage.example.test', EXPECT_SHA: SHA }
const frontend = env.STAGING_URL + '/build.json'
const backend = env.STAGING_API_URL + '/api/health'
const goodResponse = url => Response.json(url === frontend ? { commit: SHA } : { ok: true, build: { commit: SHA } })

test('exact staging markers from both configured origins are required', async () => {
  const requests = []
  const result = await verifyStagingRevision(env, async (url, options) => {
    requests.push(url)
    assert.equal(options.redirect, 'manual')
    assert.equal(options.credentials, 'omit')
    assert.equal(options.cache, 'no-store')
    return goodResponse(url)
  })
  assert.deepEqual(requests.sort(), [frontend, backend].sort())
  assert.deepEqual(result, { ok: true, problems: [], expected: SHA, frontend: SHA, backend: SHA })
})

test('unknown, differing, or unavailable revisions do not pass; health must be positive', async () => {
  for (const [target, response, reason] of [
    [frontend, () => Response.json({ commit: 'b'.repeat(40) }), 'frontend: revision mismatch'],
    [frontend, () => Response.json({}), 'frontend: revision unknown'],
    [backend, () => Response.json({ ok: true, build: { commit: 'b'.repeat(40) } }), 'backend: revision mismatch'],
    [backend, () => Response.json({ ok: false, build: { commit: SHA } }), 'backend: health unconfirmed'],
    [backend, () => Response.json({ build: { commit: SHA } }), 'backend: health unconfirmed'],
    [backend, () => new Response('synthetic confidential', { status: 503 }), 'backend: HTTP 503'],
    [frontend, () => Response.redirect('https://example.invalid/build.json'), 'frontend: HTTP 302'],
    [frontend, () => new Response('synthetic confidential'), 'frontend: response unavailable'],
    [frontend, () => Response.json({ commit: SHA, extra: 'x'.repeat(32768) }), 'frontend: response unavailable'],
  ]) {
    const result = await verifyStagingRevision(env, async url => url === target ? response() : goodResponse(url))
    assert.equal(result.ok, false, reason)
    assert.deepEqual(result.problems, [reason])
    assert.doesNotMatch(JSON.stringify(result), /synthetic confidential|example\.invalid/)
  }
})

test('invalid configuration fails without making any network request', async () => {
  for (const bad of [{ ...env, EXPECT_SHA: 'main' }, { ...env, STAGING_URL: '' }, { ...env, STAGING_API_URL: 'https://panaceamed-backend.onrender.com' }]) {
    let requests = 0
    const result = await verifyStagingRevision(bad, async () => { requests++; throw new Error('unexpected') })
    assert.equal(result.ok, false)
    assert.equal(requests, 0)
  }
})

test('network failure returns a bounded reason without raw errors or credentials', async () => {
  const result = await verifyStagingRevision(env, async () => { throw new Error('synthetic confidential') })
  assert.deepEqual(result.problems, ['frontend: response unavailable', 'backend: response unavailable'])
  assert.doesNotMatch(JSON.stringify(result), /synthetic confidential/)
})

test('manual staging gate checks both revisions before and after browser smoke, never relaxes failures', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/staging-gate.yml', import.meta.url), 'utf8')
  const pre = workflow.indexOf('name: Verify staging revision before smoke')
  const browser = workflow.indexOf('name: Staging browser check')
  const post = workflow.indexOf('name: Verify staging revision after smoke')
  assert.ok(pre >= 0 && pre < browser && browser < post)
  assert.equal((workflow.match(/run: node scripts\/qa\/staging-revision\.mjs/g) || []).length, 2)
  assert.equal((workflow.match(/EXPECT_SHA: \$\{\{ github\.sha \}\}/g) || []).length, 3)
  assert.doesNotMatch(workflow, /continue-on-error|staging-revision\.mjs[^\n]*\|\|/)
})
