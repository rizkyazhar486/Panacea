import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { mediapipeNoLog, withoutLog } from '../vite/mediapipeNoLog.mjs'

const file = new URL('../../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs', import.meta.url)

test('the installed MediaPipe bundle is left with no Google address to report to', () => {
  const before = readFileSync(file, 'utf8')
  assert.ok(before.includes('odml.pa.googleapis.com'), 'the check is only useful while the library still carries the address')
  const after = withoutLog(before)
  assert.ok(!after.includes('odml.pa.googleapis.com'), 'the log address is still in the bundle')
  assert.equal(before.length - after.length, ('https://odml.pa.googleapis.com/v1/log'.length - 'data:,'.length) * (before.split('odml.pa.googleapis.com/v1/log').length - 1))
})

test('a library version without the known address stops the build', () => {
  const plugin = mediapipeNoLog()
  const context = { error(message) { throw new Error(message) } }
  assert.throws(() => plugin.transform.call(context, 'export {}', '/x/node_modules/@mediapipe/tasks-vision/vision_bundle.mjs'), /usage log address/)
  assert.equal(plugin.transform.call(context, 'export {}', '/x/src/main.ts'), null)
})

test('the app build uses it', () => {
  assert.match(readFileSync(new URL('../../vite.config.ts', import.meta.url), 'utf8'), /plugins:.*mediapipeNoLog\(\)/s)
})
