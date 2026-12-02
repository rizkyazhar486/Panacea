import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadTypeScriptSubject } from './load-typescript-subject.mjs'

// Pemilih bahasa menampilkan tujuh bahasa, tetapi hanya dua yang berkamus. Yang
// diuji di sini adalah satu janji: bahasa berkamus kosong TIDAK PERNAH menjadi
// bahasa aktif, dari jalur mana pun — penekanan tombol maupun preferensi lama
// yang tersimpan di perangkat.

// localStorage palsu; i18n.ts membacanya lewat try/catch, jadi tanpa ini seluruh
// berkas tetap jalan tetapi ujinya tidak menguji apa-apa.
const penyimpanan = new Map()
globalThis.localStorage = {
  getItem: (k) => (penyimpanan.has(k) ? penyimpanan.get(k) : null),
  setItem: (k, v) => penyimpanan.set(k, String(v)),
  removeItem: (k) => penyimpanan.delete(k),
}
globalThis.document = { documentElement: { lang: '', dir: '' } }

const i18nPath = fileURLToPath(new URL('../../src/lib/i18n.ts', import.meta.url))
const { LANGS, bahasaSiap, getLang, setLang, t } = await loadTypeScriptSubject(i18nPath)

const SIAP = ['id', 'en']
const BELUM = ['zh', 'ar', 'fr', 'ja', 'nl']

test('bahasa_siap_persis_indonesia_dan_inggris', () => {
  assert.deepEqual(LANGS.filter((l) => l.siap).map((l) => l.id).sort(), [...SIAP].sort())
  assert.deepEqual(LANGS.filter((l) => !l.siap).map((l) => l.id).sort(), [...BELUM].sort())
})

test('menerima_perpindahan_ke_bahasa_berkamus', () => {
  for (const kode of SIAP) {
    penyimpanan.clear()
    assert.equal(setLang(kode), true, `${kode} seharusnya diterima`)
    assert.equal(penyimpanan.get('pmd-lang'), kode, `${kode} seharusnya tersimpan`)
    assert.equal(getLang(), kode)
    assert.equal(globalThis.document.documentElement.lang, kode)
  }
})

test('menolak_perpindahan_ke_bahasa_tanpa_kamus_tanpa_efek_samping', () => {
  for (const kode of BELUM) {
    penyimpanan.clear()
    penyimpanan.set('pmd-lang', 'id')
    globalThis.document.documentElement.lang = 'id'

    assert.equal(setLang(kode), false, `${kode} seharusnya ditolak`)
    // Penolakan harus TANPA jejak: preferensi dan <html lang> tetap seperti semula.
    assert.equal(penyimpanan.get('pmd-lang'), 'id', `${kode} tidak boleh tertulis`)
    assert.equal(getLang(), 'id')
    assert.equal(globalThis.document.documentElement.lang, 'id')
  }
})

test('menolak_preferensi_lama_yang_tersimpan_untuk_bahasa_tanpa_kamus', () => {
  // Perangkat yang sempat memilih bahasa itu sebelum dikunci tidak boleh
  // menghidupkannya kembali diam-diam saat aplikasi dibuka.
  for (const kode of BELUM) {
    penyimpanan.clear()
    penyimpanan.set('pmd-lang', kode)
    assert.equal(getLang(), 'en', `${kode} tersimpan seharusnya mundur ke en`)
  }
})

test('menolak_kode_bahasa_sampah', () => {
  for (const sampah of ['', 'EN', 'en-US', 'xx', 'null', '../locales/id']) {
    penyimpanan.clear()
    penyimpanan.set('pmd-lang', 'id')
    assert.equal(bahasaSiap(sampah), false, `${JSON.stringify(sampah)} bukan bahasa siap`)
    assert.equal(setLang(sampah), false, `${JSON.stringify(sampah)} seharusnya ditolak`)
    assert.equal(penyimpanan.get('pmd-lang'), 'id')
  }
})

test('kamus_dua_bahasa_siap_tetap_lengkap', () => {
  // Bahasa yang siap wajib punya terjemahan untuk setiap kunci DICT; inilah
  // yang membedakannya dari lima bahasa yang dikunci.
  for (const kode of SIAP) {
    for (const kunci of ['appearance', 'language', 'theme', 'save', 'notifications']) {
      const nilai = t(kunci, kode)
      assert.equal(typeof nilai, 'string')
      assert.notEqual(nilai, kunci, `${kunci} tidak boleh jatuh ke nama kuncinya di ${kode}`)
      assert.ok(nilai.length > 0, `${kunci} kosong di ${kode}`)
    }
  }
})

test('pemilih_bahasa_menandai_yang_belum_siap_dan_mematikan_tombolnya', () => {
  // Regresi: pernah tujuh bahasa ditawarkan sebagai tombol hidup padahal lima
  // kamusnya kosong, sehingga menekannya tidak mengubah apa pun.
  const berkas = [
    '../../src/pages/dashboard/Settings.tsx',
    '../../src/domains/simple-mode/ui/SimpleHome.tsx',
  ]
  for (const rel of berkas) {
    const sumber = readFileSync(new URL(rel, import.meta.url), 'utf8')
    assert.match(sumber, /disabled=\{!l\.siap\}/, `${rel} harus mematikan tombol bahasa yang belum siap`)
    assert.match(sumber, /aria-disabled=\{!l\.siap\}/, `${rel} harus menandainya bagi pembaca layar`)
    assert.match(sumber, /Coming soon/, `${rel} harus menjelaskan kenapa tombolnya mati`)
  }
})
