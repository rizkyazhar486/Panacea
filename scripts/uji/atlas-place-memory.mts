// Kembali ke sebuah tempat di atlas: pilihan dan kamera seperti saat ditinggalkan.
// Menjaga: tombol dan ketukan mencatat sebelum keadaan berubah; Kembali milik browser mencatat sesudahnya; tempat yang
// dibuka maju atau belum pernah dibuka tidak mendapat keadaan lama; catatan terbaru menang.
import assert from 'node:assert/strict'
import { createPlaceMemory } from '../../src/domains/body-exposure/engine/atlas-stage/placeMemory.ts'

const tidakBoleh = () => { throw new Error('tidak boleh membaca pandangan di sini') }

// 1. Tombol: ginjal kanan dipilih, turun ke korteks, lalu Kembali.
{
  const m = createPlaceMemory<string>()
  m.leaving('kidney', 'kidney-cortex', () => 'ginjal kanan, kamera A')
  // Saat alamat berganti, pembacaan kedua sudah melihat keadaan baru, jadi tidak boleh dipakai.
  assert.equal(m.arrived('kidney', 'kidney-cortex', tidakBoleh, false), null)
  m.leaving('kidney-cortex', 'kidney', () => 'korteks')
  assert.equal(m.arrived('kidney-cortex', 'kidney', tidakBoleh, true), 'ginjal kanan, kamera A')
}
// 2. Browser Kembali lalu Maju: tidak ada `leaving`, keadaan terakhir dicatat saat alamat berganti.
{
  const m = createPlaceMemory<string>()
  m.leaving('body', 'heart', () => 'tubuh')
  m.arrived('body', 'heart', tidakBoleh, false)
  assert.equal(m.arrived('heart', 'body', () => 'jantung diputar', true), 'tubuh')
  assert.equal(m.arrived('body', 'heart', () => 'tubuh 2', true), 'jantung diputar')
  assert.equal(m.arrived('heart', 'body', () => 'jantung 2', true), 'tubuh 2', 'catatan terbaru menang')
}
// 3. Membuka tempat yang sama dari daftar atau pencarian (bukan kembali) memakai cara bukanya yang biasa.
{
  const m = createPlaceMemory<string>()
  m.leaving('kidney', 'body', () => 'lama')
  assert.equal(m.arrived('kidney', 'body', tidakBoleh, false), null)
  m.leaving('body', 'kidney', () => 'tubuh')
  assert.equal(m.arrived('body', 'kidney', tidakBoleh, false), null)
}
// 4. Tempat yang belum pernah dibuka, muat pertama, dan pindah ke tempat yang sama.
{
  const m = createPlaceMemory<string>()
  assert.equal(m.arrived('kidney', 'kidney', tidakBoleh, true), null, 'muat pertama tidak mencatat apa pun')
  m.leaving('kidney', 'kidney', tidakBoleh)
  // Pindah ke diri sendiri tidak meninggalkan tanda, jadi Kembali milik browser sesudahnya tetap dicatat.
  assert.equal(m.arrived('kidney', 'system-urinary', () => 'ginjal', true), null)
  assert.equal(m.arrived('system-urinary', 'kidney', () => 'sistem', true), 'ginjal')
}
// 5. Dua ingatan tidak berbagi isi.
{
  const a = createPlaceMemory<string>(), b = createPlaceMemory<string>()
  a.leaving('heart', 'body', () => 'a')
  assert.equal(b.arrived('body', 'heart', () => 'tubuh', true), null)
}

console.log('atlas-place-memory: OK')
