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

// ─────────────────────────────────────────────────────────────────────────────
// Lapisan kedua: kamus kalimat. Kunci kamusnya adalah kalimat Inggrisnya sendiri,
// jadi terjemahan yang tertinggal GAGAL DENGAN AMAN — layarnya berbahasa Inggris,
// bukan menampilkan kunci mentah. Yang diuji di sini: jangan sampai ada layar yang
// separuh Inggris separuh Indonesia, karena itulah cacat yang sebenarnya terlihat.
// ─────────────────────────────────────────────────────────────────────────────

import { execSync } from 'node:child_process'

const akar = new URL('../../', import.meta.url)
const bacaRepo = (rel) => readFileSync(new URL(rel, akar), 'utf8')

function literalTr(isi) {
  const keluar = new Set()
  for (const m of isi.matchAll(/\btr\(\s*(["'])((?:(?!\1)[^\\]|\\.)*)\1/g)) {
    keluar.add(m[2].replace(/\\(["'])/g, '$1'))
  }
  return keluar
}

function kunciKamus(isi) {
  const keluar = new Set()
  for (const m of isi.matchAll(/^  (["'])((?:(?!\1)[^\\]|\\.)*)\1\s*:/gm)) {
    keluar.add(m[2].replace(/\\(["'])/g, '$1'))
  }
  return keluar
}

const berkasTr = execSync(
  "grep -rl '\\btr(' src --include=*.tsx --include=*.ts",
  { cwd: fileURLToPath(akar), encoding: 'utf8' },
).trim().split('\n').filter(Boolean)

test('kamus_indonesia_tanpa_kunci_ganda', () => {
  // Kunci ganda adalah galat TS1117, dan yang terakhir diam-diam menang.
  const isi = bacaRepo('src/locales/id.ts')
  const terlihat = new Set()
  const ganda = []
  for (const m of isi.matchAll(/^  (["'])((?:(?!\1)[^\\]|\\.)*)\1\s*:/gm)) {
    const k = m[2].replace(/\\(["'])/g, '$1')
    if (terlihat.has(k)) ganda.push(k)
    terlihat.add(k)
  }
  assert.deepEqual(ganda, [], 'kunci kamus tidak boleh ganda')
})

test('tiap_kalimat_tr_punya_terjemahan_indonesia', () => {
  // Kalau satu kalimat dibungkus tr() tetapi tidak ada di id.ts, layarnya jadi
  // campur saat bahasanya Indonesia — persis keadaan yang sedang diperbaiki.
  const kunci = kunciKamus(bacaRepo('src/locales/id.ts'))
  const hilang = []
  for (const f of berkasTr) {
    for (const kalimat of literalTr(bacaRepo(f))) {
      if (!kunci.has(kalimat)) hilang.push(`${f}: ${kalimat}`)
    }
  }
  assert.deepEqual(hilang, [], 'tiap kalimat tr() wajib punya terjemahan Indonesia')
})

test('layar_yang_sudah_dibereskan_tidak_lagi_memuat_teks_indonesia_mentah', () => {
  // Regresi: berkas-berkas ini pernah mencampur dua bahasa dalam satu layar.
  const sudahBeres = [
    'src/components/layout/Shell.tsx',
    'src/components/layout/AppStatus.tsx',
    'src/components/tiles/UbinMotivasi.tsx',
    'src/components/dashboard/OnboardingTour.tsx',
    'src/components/QrHealthPassModal.tsx',
    'src/pages/medstudy/PainDiary.tsx',
    'src/pages/bodyhub/DataLab.tsx',
    'src/pages/bodyhub/AlcoholCalculator.tsx',
    'src/pages/wellness/Kitab.tsx',
    'src/pages/wellness/Adzan.tsx',
    'src/pages/wellness/KisahNabi.tsx',
    'src/domains/body-exposure/ui/BodyExposureLocalHub.tsx',
    'src/pages/landing/sections/HeroSection.tsx',
    'src/pages/landing/sections/LandingCtaSection.tsx',
    'src/pages/landing/sections/RolesSection.tsx',
    'src/pages/landing/sections/XRayBody.tsx',
    'src/components/landing/PricingSection.tsx',
    'src/shared/adaptive/AdaptiveDataView.tsx',
    'src/components/clinical/RecentLabClosureCard.tsx',
  ]
  // Kata-kata ini tidak pernah muncul dalam kalimat Inggris, jadi kemunculannya
  // di teks yang terlihat berarti ada kalimat yang tertinggal.
  const KATA_ID = /\b(yang|untuk|dengan|tidak|Anda|adalah|sudah|belum|tutup|unggah|unduh|pilih|simpan|pengaturan|kembali|jadwal|dibaca|diambil)\b/i
  const temuan = []
  for (const f of sudahBeres) {
    const isi = bacaRepo(f)
    // Hanya teks JSX yang terlihat dan prop teks; komentar Indonesia tetap boleh.
    const terlihat = [
      ...[...isi.matchAll(/>[ \t]*([A-Za-zÀ-ÿ][^<>{}\n]{3,160}?)[ \t]*</g)].map((m) => m[1]),
      ...[...isi.matchAll(/(?:label|title|subtitle|placeholder|aria-label|alt)=["']([^"']{4,160})["']/g)].map((m) => m[1]),
    ]
    for (const teks of terlihat) if (KATA_ID.test(teks)) temuan.push(`${f}: ${teks}`)
  }
  assert.deepEqual(temuan, [], 'layar ini harus berbahasa Inggris dengan terjemahan di src/locales/id.ts')
})
