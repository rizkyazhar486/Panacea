import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const exists = (path) => existsSync(new URL(`../../${path}`, import.meta.url))
const { items } = JSON.parse(read('ledgers/OPUS_LW500_LEDGER.json'))
const spec = read('docs/PANACEA_LW500_SPEC.md')

/** Why an item may not claim to be finished; empty when the claim holds. */
function unproven(item, { has = exists, text = read } = {}) {
  const problems = []
  for (const field of ['kernelPath', 'uiBindingPath', 'testPath']) {
    if (!item[field]) problems.push(`${field} missing`)
    else if (!has(item[field])) problems.push(`${field} does not exist`)
  }
  if (!/^[0-9a-f]{7,40}$/.test(item.commitSha ?? '')) problems.push('commitSha missing')
  if (problems.length) return problems
  if (!text(item.testPath).includes(item.id)) problems.push('test does not name the item')
  const kernel = item.kernelPath.split('/').pop().replace(/\.tsx?$/, '')
  if (!text(item.uiBindingPath).includes(kernel)) problems.push('screen does not use the kernel')
  return problems
}

test('the ledger holds LW-001 to LW-500 once each, and the spec describes every one', () => {
  assert.deepEqual(items.map((i) => i.id), Array.from({ length: 500 }, (_, n) => `LW-${String(n + 1).padStart(3, '0')}`))
  for (const { id } of items) assert.equal(spec.split(`**${id} `).length, 2, `${id} in the spec`)
})

test('every item has a known page, pillar, mode and status', () => {
  for (const i of items) {
    assert.ok(['body', 'clinical', 'for-you'].includes(i.superPage), i.id)
    assert.ok(['longevity', 'mindfulness', 'anti_aging', 'wealth', 'wellness'].includes(i.pillar), i.id)
    assert.ok(['BIND_SHARED_KERNEL', 'EXTEND_MODULE', 'COMPOSE_CROSS_WAVE', 'NET_NEW_DOMAIN'].includes(i.integrationMode), i.id)
    assert.ok(['PENDING', 'IN_PROGRESS', 'VERIFIED'].includes(i.status), i.id)
  }
})

test('safety rules cannot be dropped', () => {
  const rule = (id) => items.find((i) => i.id === id).safety
  for (const i of items) if (i.pillar === 'wealth') assert.ok(i.safety.includes('fiduciary_boundary'), i.id)
  for (const id of ['LW-001', 'LW-002', 'LW-006', 'LW-220']) assert.ok(rule(id).includes('clock_uncertainty'), id)
  for (const id of ['LW-099', 'LW-289', 'LW-465']) assert.ok(rule(id).includes('clinical_hard_stop'), id)
  for (const id of ['LW-114', 'LW-171', 'LW-172']) assert.ok(rule(id).includes('mental_crisis'), id)
  for (const id of ['LW-123', 'LW-151', 'LW-160', 'LW-351', 'LW-499']) assert.ok(rule(id).includes('local_only'), id)
})

test('an item is VERIFIED only with a kernel, a screen that uses it, and a test that names it', () => {
  for (const i of items) {
    if (i.status === 'VERIFIED') assert.deepEqual(unproven(i), [], i.id)
    if (i.status === 'PENDING') assert.equal(i.commitSha, null, `${i.id} is pending but names a commit`)
  }
  const claim = { id: 'LW-001', kernelPath: 'a/clock.ts', uiBindingPath: 'b/Card.tsx', testPath: 'c/clock.mts', commitSha: 'abcdef1' }
  const files = { 'a/clock.ts': '', 'b/Card.tsx': "from '../a/clock'", 'c/clock.mts': '// LW-001' }
  const fake = (over = {}) => ({ has: (p) => p in files, text: (p) => over[p] ?? files[p] })
  assert.deepEqual(unproven(claim, fake()), [])
  assert.deepEqual(unproven({ ...claim, kernelPath: null }, fake()), ['kernelPath missing'])
  assert.deepEqual(unproven(claim, fake({ 'b/Card.tsx': 'nothing' })), ['screen does not use the kernel'])
  assert.deepEqual(unproven(claim, fake({ 'c/clock.mts': 'nothing' })), ['test does not name the item'])
})
