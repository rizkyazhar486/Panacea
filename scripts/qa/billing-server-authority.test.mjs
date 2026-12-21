import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const src = readFileSync('src/pages/admin/Billing.tsx', 'utf8')

test('owner top-up verification uses server API and never localStorage depositTokens', () => {
  assert.doesNotMatch(src, /pm_topup_proofs/)
  assert.doesNotMatch(src, /\bdepositTokens\b/)
  assert.match(src, /api\.listTopups\(\)/)
  assert.match(src, /api\.decideTopup\(id,\s*approve\)/)
})

test('manual bank transfer submission never swallows server failures', () => {
  assert.doesNotMatch(src, /api\.topupRequest\([^)]*\)\.catch/)
  assert.match(src, /await api\.topupRequest\(amount\)/)
  assert.match(src, /!Number\.isSafeInteger\(amount\)\s*\|\|\s*amount\s*<=\s*0/)
})

test('client-only AI-EMR plan checkout is paused when backend is enabled', () => {
  assert.match(src, /disabled=\{backendEnabled \|\| active \|\| wallet\.balance < pl\.price\}/)
  assert.match(src, /\{!backendEnabled && buyPlan &&/)
  assert.doesNotMatch(src, /Claude AI verification for internal templates/)
})

test('backend withdrawal validates amount with parseWithdrawAmount', () => {
  const withdrawFn = src.slice(src.indexOf('async function withdraw()'))
  assert.match(withdrawFn, /parseWithdrawAmount\(String\(amount\)\)/)
})
