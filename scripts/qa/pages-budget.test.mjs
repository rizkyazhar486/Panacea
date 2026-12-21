import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { checkPagesBudget } from './pages-budget.mjs'

const ci = { GITHUB_ACTIONS: 'true', GITHUB_WORKFLOW: 'Validate changes' }
test('validation runs a separate public profile after the default budget', () => {
  const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts
  assert.match(scripts.build, /node scripts\/qa\/bundle-budget\.mjs$/)
  assert.equal(scripts.postbuild, 'node scripts/qa/pages-budget.mjs')
  for (const env of [{}, { ...ci, GITHUB_ACTIONS: 'false' }, { ...ci, GITHUB_WORKFLOW: 'Deploy to GitHub Pages' }])
    checkPagesBudget(env, () => assert.fail('unexpected second build'))
})

for (const scenario of ['small', 'oversize', 'build error']) {
  test('Pages profile cleans up and preserves budget outcome: ' + scenario, () => {
    let dir
    let calls = 0
    const input = { ...ci, BUNDLE_BASELINE: 'missing', QA_OUT: 'unused', WORKERS_CI_BRANCH: 'preview' }
    const check = () => checkPagesBudget(input, (node, args, { env }) => {
      calls++
      assert.equal(env.VITE_API_URL, 'https://panaceamed-backend.onrender.com')
      assert.equal(env.WORKERS_CI_BRANCH, undefined)
      assert.equal(env.QA_OUT, undefined)
      assert.equal(env.BUNDLE_BASELINE, undefined)
      if (calls === 1) {
        assert.deepEqual(args.slice(0, 3), ['node_modules/vite/bin/vite.js', 'build', '--outDir'])
        dir = args[3]
        assert.ok(existsSync(dir))
        if (scenario === 'build error') throw new Error('build failed')
        writeFileSync(join(dir, 'index.html'), '<script type="module" src="./app.js"></script>')
        writeFileSync(join(dir, 'app.js'), scenario === 'small' ? 'export {}' : createHash('shake256', { outputLength: 250000 }).update('fixture').digest())
        return
      }
      assert.equal(env.BUNDLE_DIST, dir)
      assert.deepEqual(args, ['scripts/qa/bundle-budget.mjs'])
      execFileSync(node, args, { env, stdio: 'pipe' })
    })
    if (scenario === 'small') check()
    else assert.throws(check, scenario === 'oversize' ? /jsGzip:/ : /build failed/)
    assert.equal(calls, scenario === 'build error' ? 1 : 2)
    assert.equal(existsSync(dir), false)
    assert.equal(input.WORKERS_CI_BRANCH, 'preview')
  })
}
