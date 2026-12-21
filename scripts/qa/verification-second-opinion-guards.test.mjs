import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const ai = readFileSync('src/lib/ai.ts', 'utf8')
const verification = readFileSync('src/pages/admin/Verification.tsx', 'utf8')
const editor = readFileSync('src/pages/medstudy/Editor.tsx', 'utf8')
const marketplace = readFileSync('src/pages/finance/Marketplace.tsx', 'utf8')
const secondOpinion = readFileSync('src/pages/clinical/SecondOpinion.tsx', 'utf8')

test('verifyMaterial fails closed instead of returning fabricated approval scores', () => {
  assert.doesNotMatch(ai, /function\s+demoVerify\b/)
  assert.doesNotMatch(ai, /return\s+demoVerify\(/)
  assert.match(ai, /throw new Error\('ai_verification_unavailable'\)/)
  assert.match(ai, /throw new Error\('ai_verification_invalid_response'\)/)
})

test('Verification disables role switching, local approvals, and notifyUser when backend is enabled', () => {
  assert.match(verification, /const canVerify = !backendEnabled && currentUser\.canVerify/)
  assert.match(verification, /!backendEnabled \? \(\s*<label/)
  assert.match(verification, /disabled=\{backendEnabled \|\| busyId === m\.id\}/)
  assert.doesNotMatch(verification, /api\.notifyUser\(/)
  assert.match(verification, /role="alert"/)
})

test('Editor and Marketplace handle unavailable AI review honestly', () => {
  for (const src of [editor, marketplace]) {
    assert.match(src, /try\s*\{\s*const review = await verifyMaterial\(/)
    assert.match(src, /catch\s*\{/)
    assert.doesNotMatch(src, /Claude AI/)
  }
})

test('SecondOpinion surfaces load and submit failures instead of showing an empty queue', () => {
  assert.match(secondOpinion, /Do not assume the queue is clear/)
  assert.match(secondOpinion, /Could not load your second opinion requests/)
  assert.match(secondOpinion, /Could not send your opinion/)
  assert.doesNotMatch(secondOpinion, /\.catch\(\(\) => \{\}\)/)
  assert.doesNotMatch(secondOpinion, /ignore transient failure/)
})
