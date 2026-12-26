import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { bacaMetaGlb, klasifikasiAset, inventaris }  from './public-asset-inventory.mjs'

const fixture = (value = {asset: {version: '2.0'}, nodes: [{extras: {panacea_license: 'CC BY 4.0', panacea_source: 'Synthetic fixture'}}]}) => {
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
test('D8: GLB v2 framing with JSON-only, BIN second and aligned unknown extension chunks preserves embedded provenance', () => {
  const bin = Buffer.alloc(12)
  bin.writeUInt32LE(4, 0)
  bin.writeUInt32LE(0x004e4942, 4)
  const unknown = Buffer.alloc(12); unknown.writeUInt32LE(4,0); unknown.writeUInt32LE(0x12345678,4)
  for (const b of [fixture(), append(bin), append(unknown), append(Buffer.concat([bin, unknown]))]) {
    const meta = bacaMetaGlb(b)
    assert.deepEqual(meta, {nodes: 1, denganLisensi: 1, denganSumber: 1, hakCipta: ''})
    assert.equal(klasifikasiAset({ekstensi: 'glb', meta, adaBerkasKredit: false}), 'per-node')
  }
})
const chunk = type => { const c=Buffer.alloc(12); c.writeUInt32LE(4,0); c.writeUInt32LE(type,4); return c }
const bad = [
  ['duplicate JSON chunk', () => append(chunk(0x4e4f534a))],
  ['duplicate BIN chunk', () => append(Buffer.concat([chunk(0x004e4942),chunk(0x004e4942)]))],
  ['BIN after an extension chunk', () => append(Buffer.concat([chunk(0x12345678),chunk(0x004e4942)]))],
  ['required glTF asset version missing', () => fixture({nodes:[]})],
  ['unsupported glTF payload version', () => fixture({asset:{version:'1.0'},nodes:[]})],
  ['unsupported minimum payload version', () => fixture({asset:{version:'2.0',minVersion:'3.0'},nodes:[]})],
  ['invalid UTF-8 metadata', () => { const b=fixture({asset:{version:'2.0'},nodes:[{name:'x'}]}); b[b.indexOf(Buffer.from('"x"'))+1]=0xff; return b }],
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


test('D8: sidecar trace is not structural integrity evidence; invalid GLB remains separately identified', () => {
  const root = mkdtempSync(join(tmpdir(),'d8-integrity-'))
  try {
    mkdirSync(join(root,'public','models'),{recursive:true})
    writeFileSync(join(root,'public','models','CREDITS.txt'),'Synthetic fixture source; this credit is not structural or license verification.')
    writeFileSync(join(root,'public','models','broken.glb'),edit(8,0))
    writeFileSync(join(root,'public','models','framed.glb'),fixture())
    const results = Object.fromEntries(inventaris(root).map(row=>[row.jalur,row]))
    assert.equal(results['public/models/broken.glb'].kelas,'berkas-kredit')
    assert.equal(results['public/models/broken.glb'].integritasGlb,'invalid-or-unsupported')
    assert.equal(results['public/models/framed.glb'].integritasGlb,'framing-ok')
  } finally { rmSync(root,{recursive:true,force:true}) }
})
