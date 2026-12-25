import assert from 'node:assert/strict'
import test from 'node:test'
import { judgeWalkPress } from './superpage-walk-observation.mjs'
const before = { hash: '#/', dialogs: 0, focusInput: false, observed: true }
const same = { hash: '#/', dialogs: 0, focusInput: false, hits: 0 }
const noChange = { networkDelta: 0, sideDelta: 0, selected: false, key: 'BUTTON|Action' }
test('missing observation cannot manufacture a successful press', () => {
  assert.match(judgeWalkPress(before, null, { ...noChange, networkDelta: 1 }), /^not judged/)
  assert.match(judgeWalkPress(before, { ...same, hits: null }, { ...noChange, networkDelta: 1 }), /^not judged/)
  assert.match(judgeWalkPress({ ...before, observed: false }, { ...same, hits: 1 }, noChange), /^not judged/)
})
test('independently observed navigation or dialog is real even after observer reset', () => {
  assert.equal(judgeWalkPress(before, { ...same, hash: '#/clinical-hub', hits: null }, noChange), 'ok')
  assert.equal(judgeWalkPress(before, { ...same, dialogs: 1, hits: null }, noChange), 'ok')
})
test('unchanged control remains dead, legitimate DOM mutation counts', () => {
  assert.equal(judgeWalkPress(before, same, noChange), 'DEAD')
  assert.equal(judgeWalkPress(before, { ...same, hits: 1 }, noChange), 'ok')
  assert.equal(judgeWalkPress({ ...before, focusInput: true }, { ...same, focusInput: true }, noChange), 'DEAD')
})
