import assert from 'node:assert/strict'
import { kelompokkanPintasan, type WidgetDef } from '../../src/lib/homeWidgets.ts'

// ─────────────────────────────────────────────────────────────────────────────
// Kartu Shortcuts di Beranda dulu satu grid-cols-2 rata berisi puluhan item
// tanpa jeda sama sekali — screenshot pemakai menunjukkan 24+ baris dalam satu
// kolom tak berujung, melanggar aturan "kedalaman > kebanyakan pilihan" di
// CLAUDE.md sendiri. kelompokkanPintasan() memecahnya per kategori supaya ada
// hierarki visual; uji ini menjaga agar pengelompokan tidak kehilangan atau
// menggandakan item, dan urutan kategorinya tetap deterministik.
// ─────────────────────────────────────────────────────────────────────────────

function widget(id: string, kategori: string): WidgetDef {
  return { id, label: id, ringkas: '', ke: '/' + id, emoji: '•', kategori }
}

// Positif: beberapa kategori terselang-seling tetap terkelompok benar, dan
// urutan kategori mengikuti kemunculan PERTAMA-nya, bukan abjad.
{
  const masukan = [
    widget('a', 'Training'),
    widget('b', 'Nutrition'),
    widget('c', 'Training'),
    widget('d', 'Sleep'),
    widget('e', 'Nutrition'),
  ]
  const hasil = kelompokkanPintasan(masukan)
  assert.deepEqual(hasil.map((k) => k.kategori), ['Training', 'Nutrition', 'Sleep'],
    'urutan kategori harus mengikuti kemunculan pertama, bukan abjad')
  assert.deepEqual(hasil[0].items.map((w) => w.id), ['a', 'c'], 'item Training harus lengkap dan berurutan')
  assert.deepEqual(hasil[1].items.map((w) => w.id), ['b', 'e'], 'item Nutrition harus lengkap dan berurutan')
  assert.deepEqual(hasil[2].items.map((w) => w.id), ['d'], 'kategori dengan satu item tetap jadi kelompok sendiri')
}

// Negatif/batas: daftar kosong tidak melempar error dan tidak membuat
// kelompok hantu (kelompok kosong tanpa item nyata).
{
  const hasil = kelompokkanPintasan([])
  assert.deepEqual(hasil, [], 'daftar kosong harus menghasilkan daftar kelompok kosong, bukan error atau kelompok kosong')
}

// Batas: satu item saja menghasilkan satu kelompok berisi satu item — bukan
// dibungkus kelompok tambahan atau dipecah lagi.
{
  const hasil = kelompokkanPintasan([widget('satu', 'Faith & Life')])
  assert.equal(hasil.length, 1)
  assert.equal(hasil[0].kategori, 'Faith & Life')
  assert.equal(hasil[0].items.length, 1)
}

// Total item di semua kelompok harus sama persis dengan jumlah masukan: tidak
// boleh ada yang hilang atau tergandakan oleh pengelompokan.
{
  const masukan = Array.from({ length: 37 }, (_, i) => widget(`w${i}`, `Kategori ${i % 5}`))
  const hasil = kelompokkanPintasan(masukan)
  const totalKeluar = hasil.reduce((n, k) => n + k.items.length, 0)
  assert.equal(totalKeluar, masukan.length, 'jumlah item sebelum dan sesudah pengelompokan harus sama')
  assert.equal(new Set(hasil.map((k) => k.kategori)).size, hasil.length, 'nama kategori tidak boleh muncul sebagai dua kelompok terpisah')
}

console.log('pintasan-beranda-kelompok: ok (pengelompokan kategori lengkap, berurutan, dan deterministik)')
