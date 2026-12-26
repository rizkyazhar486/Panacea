// Waktu tunggu sebelum terbang: 12 jam hanya untuk satu selaman, 18 jam untuk selam berulang atau beberapa hari (pedoman DAN).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { peringatan, syaratTungguTerbang, waktuTerbang, type Selaman } from '../../src/lib/menyelam.ts'

const J = 3600_000
const T = Date.parse('2026-01-02T14:00:00Z')
const selam = (jamSebelum: number): Selaman => ({ id: `d${jamSebelum}`, keluar: new Date(T - jamSebelum * J).toISOString(), kedalamanMaks: 18 })

// Positif: satu selaman, dan batas tepat di jam ke-12.
assert.equal(waktuTerbang([selam(0)], T)?.syaratJam, 12)
assert.equal(waktuTerbang([selam(0)], T + 12 * J - 60_000)?.aman, false)
assert.equal(waktuTerbang([selam(0)], T + 12 * J)?.aman, true)

// Regresi: menyelam kemarin dan hari ini (selang 28 jam) dulu dianggap satu selaman dan dinyatakan aman sesudah 12 jam.
const duaHari = [selam(0), selam(28)]
assert.equal(waktuTerbang(duaHari, T)?.syaratJam, 18)
assert.equal(waktuTerbang(duaHari, T + 13 * J)?.aman, false)
assert.match(peringatan(duaHari, T + 13 * J)[0], /^Do not fly for another 5 h\./)
assert.equal(waktuTerbang(duaHari, T + 18 * J)?.aman, true)

// Berulang dalam sehari tetap 18; batas jendela 72 jam.
assert.equal(waktuTerbang([selam(0), selam(5)], T)?.syaratJam, 18)
assert.equal(waktuTerbang([selam(0), selam(71)], T)?.syaratJam, 18)
assert.equal(waktuTerbang([selam(0), selam(72)], T)?.syaratJam, 12)

// Negatif: tanpa data atau waktu rusak tidak menghasilkan pernyataan aman; waktu rusak tidak ikut dihitung.
assert.equal(waktuTerbang([], T), null)
assert.equal(waktuTerbang([{ ...selam(0), keluar: 'bukan-waktu' }], T), null)
assert.deepEqual(syaratTungguTerbang([T, NaN]), { syaratJam: 12, jumlah72: 1 })

// Log tidak mencatat dekompresi, jadi tidak boleh menyatakan selamannya tanpa dekompresi atau menulis "Clear".
assert.match(waktuTerbang([selam(0)], T)!.alasan, /only if it needed no decompression stops/)
const halaman = readFileSync(new URL('../../src/pages/fitness/Menyelam.tsx', import.meta.url), 'utf8')
assert.ok(!halaman.includes("'Clear'") && halaman.includes('decompression stops, which this log'))
// Notifikasi memakai aturan yang sama, bukan salinannya.
const ringkasan = readFileSync(new URL('../../src/lib/ringkasan.ts', import.meta.url), 'utf8')
assert.ok(ringkasan.includes('syaratTungguTerbang(waktu).syaratJam') && !ringkasan.includes('dalam72'))
console.log('menyelam-terbang: semua lulus')
