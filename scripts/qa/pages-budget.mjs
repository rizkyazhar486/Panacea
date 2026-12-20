// Exercise the public API build in Validate changes without changing dist,
// sending requests, loading TURN credentials or publishing a second artifact.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

export function checkPagesBudget(env, run = execFileSync) {
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_WORKFLOW !== 'Validate changes') return
  const dir = mkdtempSync(join(tmpdir(), 'panacea-pages-'))
  try {
    // Public origin observed on Pages run 50459947656. Keep in sync with
    // vars.VITE_API_URL. This checks one production profile, not all deploys.
    const profile = { ...env, VITE_API_URL: 'https://panaceamed-backend.onrender.com' }
    delete profile.WORKERS_CI_BRANCH
    delete profile.QA_OUT
    delete profile.BUNDLE_BASELINE
    console.log('[pages-budget] public API profile')
    run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dir, '--logLevel', 'warn'],
      { env: profile, stdio: 'inherit' })
    run(process.execPath, ['scripts/qa/bundle-budget.mjs'],
      { env: { ...profile, BUNDLE_DIST: dir }, stdio: 'inherit' })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) checkPagesBudget(process.env)
