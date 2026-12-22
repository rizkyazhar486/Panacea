import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_TEACH_BACK } from '../../src/lib/knowledgeBridge.ts'
import { canShare, draftTotal, publicHandout, prompts } from '../../src/domains/clinical/visualConsultation.ts'

const ids = DEFAULT_TEACH_BACK.map(item => item.id)
const origin = 'https://panaceamed.id'
test('all three teach-back domains and explicit review are required for QR', () => {
  assert.deepEqual(ids, Object.keys(prompts))
  assert.equal(canShare(ids, ids, true, origin), true)
  for (const missing of ids) {
    assert.equal(canShare(ids, ids.filter(id => id !== missing), true, origin), false)
  }
  assert.equal(canShare(ids, ids, false, origin), false)
  assert.equal(canShare([], [], true, origin), false)
  assert.equal(canShare(ids, ids, true, 'https://preview.example'), false)
  assert.equal(canShare([...ids, 'unknown'], ids, true, origin), false)
})
test('the public page is static, self-contained and has no account context', () => {
  assert.equal(publicHandout, origin + '/edukasi/koroner/')
  const page = readFileSync(new URL('../../public/edukasi/koroner/index.html', import.meta.url), 'utf8')
  assert.doesNotMatch(page, /<(script|iframe|form|input|img|object)|\/api\/|localStorage|document.cookie/i)
  assert.match(page, /lang="id"/)
  assert.match(page, /default-src 'none'/)
  assert.match(page, /statin/i)
  assert.match(page, /angioplasti/i)
})
test('draft subtotal is seats × months × agreed monthly IDR, with no rounding', () => {
  assert.equal(draftTotal('5','3','10000'), 150000)
  for (const bad of ['0','-1','', '1.5','1e4','10,000',' 2','9007199254740992']) {
    assert.equal(draftTotal('1','1',bad), null)
    assert.equal(draftTotal('1',bad,'1'), null)
    assert.equal(draftTotal(bad,'1','1'), null)
  }
  assert.equal(draftTotal('100000000','100000000','1'), null)
})
