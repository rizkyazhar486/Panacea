// E7 staging release identity. Only read public build/health markers from the
// explicitly configured staging origins. No auth, raw response data, redirects,
// or provider credentials. A green public browser smoke alone is not identity.
import { execFileSync } from 'node:child_process'
import { backendHealthProblems } from '../ops/v5-gate-preflight.mjs'
import { pathToFileURL } from 'node:url'
import { stagingOriginProblem } from './staging-credentials.mjs'
const sha = value => typeof value === 'string' && /^[0-9a-f]{40}$/.test(value) ? value : null
const MAX_MARKER_BYTES = 32768
async function markerJson(response) {
  if (!response.body) throw new Error('missing marker')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let size = 0, text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > MAX_MARKER_BYTES) throw new Error('marker limit')
      text += decoder.decode(value, { stream: true })
    }
    return JSON.parse(text + decoder.decode())
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock() }
}

// Resolve main independently at both smoke boundaries. Do not use a stale
// local tracking ref, or include Git transport errors in the evidence.
export function stagingTree(expected, git = (...args) => execFileSync('git', args, {
  encoding: 'utf8', timeout: 15000, stdio: ['ignore', 'pipe', 'ignore'],
}).trim()) {
  if (!sha(expected)) return null
  try {
    if (git('rev-parse', 'HEAD') !== expected) return null
    if (git('ls-remote', '--exit-code', 'origin', 'refs/heads/main') !== expected + '\trefs/heads/main') return null
    return sha(git('rev-parse', 'HEAD^{tree}'))
  } catch { return null }
}

export async function verifyStagingRevision(env, request = fetch) {
  const expected = sha(env?.EXPECT_SHA)
  const problems = []
  const endpoints = [['frontend', 'STAGING_URL', '/build.json'], ['source', 'STAGING_URL', '/build-info.json'], ['backend', 'STAGING_API_URL', '/api/health']]
  if (!expected) problems.push('EXPECT_SHA: invalid revision')
  const tree = sha(env?.EXPECT_TREE)
  if (!tree) problems.push('EXPECT_TREE: current main checkout unconfirmed')
  for (const name of ['STAGING_URL', 'STAGING_API_URL']) {
    const problem = stagingOriginProblem(env?.[name])
    if (problem) problems.push(`${name}: ${problem}`)
  }
  if (problems.length) return { ok: false, problems, expected, frontend: null, backend: null }

  const observations = await Promise.all(endpoints.map(async ([name, key, path]) => {
    const fail = problem => ({ name, revision: null, problem: `${name}: ${problem}` })
    try {
      const origin = new URL(env[key].trim()).origin
      const response = await request(origin + path, { redirect: 'manual', credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(20000) })
      if (response.status !== 200) return fail(`HTTP ${Number.isInteger(response.status) && response.status >= 100 && response.status <= 599 ? response.status : 'unknown'}`)
      const body = await markerJson(response)
      if (name === 'source') {
        if (body?.schema !== 'panacea-frontend-build/v1' || body.dirty !== false || body.treeSha !== tree) {
          return fail('clean source tree unconfirmed')
        }
        if (body.commitSha !== expected) return fail('revision mismatch')
        return { name, revision: expected, problem: null }
      }
      if (name === 'backend' && backendHealthProblems(body).length) return fail('health unconfirmed')
      const revision = sha(name === 'frontend' ? body?.commit : body?.build?.commit)
      if (!revision) return fail('revision unknown')
      return { name, revision, problem: revision === expected ? null : `${name}: revision mismatch` }
    } catch { return fail('response unavailable') }
  }))
  problems.push(...observations.flatMap(item => item.problem ? [item.problem] : []))
  return { ok: problems.length === 0, problems, expected, frontend: observations[0].revision, backend: observations[2].revision }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const evidence = await verifyStagingRevision({ ...process.env, EXPECT_TREE: stagingTree(process.env.EXPECT_SHA) })
  console.log(JSON.stringify(evidence))
  process.exitCode = evidence.ok ? 0 : 1
}
