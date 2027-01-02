// Sentuh gambar tubuh: titik yang disentuh harus menjadi tempat dan sisi yang benar menurut orangnya sendiri.
import assert from 'node:assert/strict'
import { BODY_REGIONS } from '../../src/domains/voice/engine/heardBody.ts'
import { placeAt, placeName } from '../../src/domains/voice/engine/touchBody.ts'

const nama = (x: number, y: number) => { const p = placeAt(x, y); return p && placeName(p, 'id') }
assert.equal(nama(50, 5), 'Kepala')
assert.equal(nama(50, 15), 'Tenggorokan dan leher')
assert.equal(nama(50, 36), 'Perut')
// Kanan orang itu berada di kiri gambar.
assert.equal(nama(41.5, 69.5), 'Lutut kanan'); assert.equal(nama(58.5, 69.5), 'Lutut kiri')
assert.equal(nama(21, 50), 'Tangan kanan'); assert.equal(nama(79, 50), 'Tangan kiri')
assert.equal(nama(41.5, 92), 'Kaki kanan')
assert.equal(placeName({ region: 'knee', side: 'left' }, 'en'), 'Left knee')
// Di luar tubuh tidak menebak.
for (const [x, y] of [[3, 5], [97, 95], [5, 75]]) assert.equal(placeAt(x, y), null, `${x},${y}`)
// Setiap tempat yang bisa disentuh terpilih saat pusatnya disentuh.
for (const id of ['head', 'throat', 'chest', 'epigastrium', 'lower-abdomen', 'shoulder', 'arm', 'hand', 'hip', 'thigh', 'knee', 'leg', 'foot'])
  for (const s of BODY_REGIONS.find((r) => r.id === id)!.spots) assert.deepEqual(placeAt(s.x, s.y), { region: id, side: s.side }, id)
console.log('sentuh-tubuh: tempat dan sisi benar, di luar tubuh tidak menebak')
