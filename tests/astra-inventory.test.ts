import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { pendingInventory } from '../scripts/astra/inventory.ts'

const read = (file: string) => JSON.parse(readFileSync(new URL('../' + file, import.meta.url), 'utf8'))
const rows: ReturnType<typeof pendingInventory> = read('registry/capabilities-1000.manifest.json')
const ledger = read('ASTRA_1000_LEDGER.json')

test('exact ordered PM sequence with no duplicates or gaps', () => {
  assert.equal(rows.length, 1000)
  rows.forEach(({id}, i) => assert.equal(id, 'PM-' + String(i + 1).padStart(4, '0')))
})

test('independent cluster sizes and sprint assignments match Section 3', () => {
  const sizes = [
    Array(10).fill(10), Array(6).fill(20), Array(7).fill(20),
    [25,25,25,20,25,20], [18,26,18,24,24,20,20],
    [30,30,30,30,28,27], [30,30,30,30,27,28],
  ]
  let index = 0
  sizes.forEach((wave, w) => wave.forEach((size, c) => {
    for (let i = 0; i < size; i++) {
      const row = rows[index++]
      assert.equal(row.wave, w + 1)
      assert.equal(row.sprint, w + 3)
      assert.equal(row.cluster, 'W' + (w + 1) + 'C' + String(c + 1).padStart(2, '0'))
    }
  }))
  assert.equal(index, rows.length)
  assert.equal(new Set(rows.map(row => row.cluster)).size, ledger.clusterCount)
})

test('bootstrap is reproducible and inventory evidence confers no verification', () => {
  assert.deepEqual(rows, pendingInventory())
  assert.equal(ledger.pendingCount, rows.length)
  assert.equal(ledger.implementedCount, 0)
  assert.equal(ledger.uniqueVerifiedIds, 0)
  assert.equal(ledger.audit.status, 'NOT_RUN')
})
