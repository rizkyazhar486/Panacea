import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'

const res = spawnSync(process.execPath, [resolve(process.cwd(), 'scripts/arch/verify-architecture.mjs')], {
  encoding: 'utf8',
})
assert.equal(res.status, 0, `architecture:verify failed:\n${res.stdout}\n${res.stderr}`)
assert.match(res.stdout, /architecture:verify PASSED/)
console.log('architecture-security-boundaries: PASS')
