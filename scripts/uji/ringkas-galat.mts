import assert from 'node:assert/strict'
import { ringkasGalat, MAKS_PESAN_GALAT, MAKS_RUTE_GALAT } from '../../src/shared/kernel/ringkasGalat.ts'

assert.deepEqual(ringkasGalat(new TypeError('x is undefined'), '#/harian'), { pesan: 'TypeError', rute: '/harian' })
assert.deepEqual(ringkasGalat('boom', '/emr'), { pesan: 'Unknown', rute: '/emr' })

for (const value of [null, undefined, '', '   ', 0, false, Symbol('s')]) {
  assert.equal(ringkasGalat(value, '#/').pesan, 'Unknown')
}
const unsafe = { toString() { throw new Error('never stringify private data') } }
assert.equal(ringkasGalat(unsafe, '#/').pesan, 'Unknown')
const trapped = new Proxy({}, { getPrototypeOf() { throw new Error('never recurse') } })
assert.equal(ringkasGalat(trapped, '#/').pesan, 'Unknown')
for (const route of [undefined, null, 5, {}, []]) assert.equal(ringkasGalat(new Error('e'), route).rute, '/')

for (const text of ['a'.repeat(MAKS_PESAN_GALAT), 'a'.repeat(MAKS_PESAN_GALAT + 1), 'baris1\nbaris2\t\u0007x']) {
  assert.equal(ringkasGalat(text, '#/').pesan, 'Unknown')
}
assert.ok(ringkasGalat('e', '#/' + 'r'.repeat(MAKS_RUTE_GALAT)).rute.length <= MAKS_RUTE_GALAT)
assert.equal(ringkasGalat('e', '#/emr?patient=123&nama=Budi').rute, '/emr')
assert.equal(ringkasGalat('e', '#/emr').rute, ringkasGalat('e', '#/emr?x=1').rute)
assert.deepEqual(ringkasGalat(new Error('d'), '#/a?b'), ringkasGalat(new Error('d'), '#/a?b'))

const confidential = ringkasGalat(new Error('synthetic private patient diagnosis'), '#/emr/synthetic-patient?name=private')
assert.doesNotMatch(JSON.stringify(confidential), /synthetic|private|diagnosis/)
assert.equal(confidential.rute, '/emr')
assert.deepEqual(ringkasGalat(new Error('sensitive'), '#/body-exposure/canonical?patient=secret'), { pesan: 'Error', rute: '/body' })
console.log('ringkas-galat: deterministic bounded categories; private exception and route data excluded')
