import test from 'node:test'
import assert from 'node:assert/strict'
import { bacaMetaGlb, klasifikasiAset } from './public-asset-inventory.mjs'

const fixture = (value = {nodes: [{extras: {panacea_license: 'CC BY 4.0', panacea_source: 'Synthetic fixture'}}]}) => {
  const json = Buffer.from(JSON.stringify(value))
  const padded = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 0x20)])
  const header = Buffer.alloc(20)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(20 + padded.length, 8)
  header.writeUInt32LE(padded.length, 12)
  header.writeUInt32LE(0x4e4f534a, 16)
  return Buffer.concat([header, padded])
}
const edit = (offset, value) => { const b = fixture(); b.writeUInt32LE(value, offset); return b }
const append = (suffix) => {
  const b = Buffer.concat([fixture(), suffix])
  b.writeUInt32LE(b.length, 8)
  return b
}
test('D8: valid GLB v2 JSON-only and aligned BIN chunk preserve embedded provenance', () => {
  const bin = Buffer.alloc(12)
  bin.writeUInt32LE(4, 0)
  bin.writeUInt32LE(0x004e4942, 4)
  for (const b of [fixture(), append(bin)]) {
    const meta = bacaMetaGlb(b)
    assert.deepEqual(meta, {nodes: 1, denganLisensi: 1, denganSumber: 1, hakCipta: ''})
    assert.equal(klasifikasiAset({ekstensi: 'glb', meta, adaBerkasKredit: false}), 'per-node')
  }
})
const bad = [
  ['wrong GLB version', () => edit(4, 1)],
  ['declared total longer than actual', () => edit(8, fixture().length + 4)],
  ['declared total shorter than actual', () => edit(8, fixture().length - 4)],
  ['JSON chunk longer than file with valid JSON prefix', () => edit(12, fixture().readUInt32LE(12) + 4)],
  ['unaligned JSON length', () => edit(12, fixture().readUInt32LE(12) + 1)],
  ['zero JSON length', () => edit(12, 0)],
  ['truncated following chunk header', () => append(Buffer.alloc(4))],
  ['truncated following chunk payload', () => { const h = Buffer.alloc(8); h.writeUInt32LE(4, 0); return append(h) }],
  ['unaligned following chunk', () => { const h = Buffer.alloc(12); h.writeUInt32LE(1, 0); return append(h) }],
  ['array JSON root', () => fixture([])],
  ['null JSON root', () => fixture(null)],
]
for (const [name, make] of bad) {
  test('D8: rejects ' + name, () => {
    const meta = bacaMetaGlb(make())
    assert.equal(meta, null)
    assert.equal(klasifikasiAset({ekstensi: 'glb', meta, adaBerkasKredit: false}), 'tanpa-jejak')
  })
}
