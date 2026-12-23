// Uji posisi pantulan kilau dari posisi gulir: positif, negatif, batas.
//
// Kenapa ada: nilai ini ditulis ke variabel CSS pada setiap bingkai guliran di
// perangkat sentuh. Nilai di luar 0-100 membuat pantulan melompat keluar
// kartu, dan input yang tidak masuk akal (dokumen tak bisa digulir, NaN dari
// pembacaan tata letak yang belum siap) harus menghasilkan posisi diam yang
// jelas, bukan angka tebakan.
import assert from 'node:assert/strict'
import { kemajuanGulir } from '../../src/lib/kilau.ts'

// Positif: pemetaan linear pada rentang yang sah.
assert.equal(kemajuanGulir(0, 1000), 0)
assert.equal(kemajuanGulir(500, 1000), 50)
assert.equal(kemajuanGulir(1000, 1000), 100)
assert.equal(kemajuanGulir(250, 1000), 25)
assert.equal(kemajuanGulir(1, 4), 25)

// Batas: tepat di tepi, dan satu langkah di luarnya (gulir karet iOS).
assert.equal(kemajuanGulir(-1, 1000), 0, 'gulir karet di puncak dijepit')
assert.equal(kemajuanGulir(-9999, 1000), 0)
assert.equal(kemajuanGulir(1001, 1000), 100, 'gulir karet di dasar dijepit')
assert.equal(kemajuanGulir(9999, 1000), 100)

// Negatif: dokumen yang tidak bisa digulir tidak punya kemajuan.
assert.equal(kemajuanGulir(0, 0), 50, 'tinggi nol: diam di tengah, bukan dibagi nol')
assert.equal(kemajuanGulir(100, 0), 50)
assert.equal(kemajuanGulir(100, -5), 50, 'tinggi negatif tidak mungkin: tolak')

// Negatif: pembacaan tata letak yang belum siap tidak boleh bocor jadi NaN.
assert.equal(kemajuanGulir(Number.NaN, 1000), 50)
assert.equal(kemajuanGulir(100, Number.NaN), 50)
assert.equal(kemajuanGulir(Number.POSITIVE_INFINITY, 1000), 50)
assert.equal(kemajuanGulir(100, Number.POSITIVE_INFINITY), 50)
assert.equal(kemajuanGulir(Number.NEGATIVE_INFINITY, 1000), 50)

// Berpasangan: hanya tinggi maksimumnya yang berbeda antara tolak dan terima.
assert.equal(kemajuanGulir(100, 0), 50)
assert.equal(kemajuanGulir(100, 200), 50)

// Hasilnya selalu angka berhingga di dalam rentang.
for (const [y, t] of [[0, 1], [1, 1], [-5, 1], [7, 3], [1e9, 1e9]] as const) {
  const v = kemajuanGulir(y, t)
  assert.ok(Number.isFinite(v), `hasil tidak berhingga untuk (${y}, ${t})`)
  assert.ok(v >= 0 && v <= 100, `hasil di luar rentang untuk (${y}, ${t}): ${v}`)
}

console.log('kilau kemajuan gulir lulus: linear di rentang sah, dijepit di tepi, fail-closed pada input tak sah')
