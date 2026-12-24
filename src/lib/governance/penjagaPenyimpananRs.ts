/*
 * PENJAGA PENYIMPANAN PERAMBAN — MODE RUMAH SAKIT.
 *
 * Peramban di ruang periksa dipakai bergantian. Di mode RS, data klinis (rekam
 * SOAP, tanda vital, pasien, antrean kirim, catatan alat klinis) hanya boleh
 * hidup di server dan di memori tab, tidak di disk peramban.
 *
 * Ada ratusan penulisan localStorage/sessionStorage di aplikasi ini, dan yang
 * baru terus bertambah. Karena itu kebijakannya TOLAK SECARA BAWAAN, dipasang di
 * satu tempat (Storage.prototype), bukan ditambal per pemanggil:
 *
 *   - hanya kunci di DAFTAR IZIN (preferensi tampilan dan sesi staf) yang
 *     benar-benar ditulis ke peramban;
 *   - semua kunci lain dilayani dari memori: halaman tetap bekerja, isinya
 *     hilang saat tab ditutup, dimuat ulang, atau sesi berakhir;
 *   - IndexedDB tidak tersedia. Pemakainya sudah punya jalur "tidak didukung";
 *   - salinan LAMA di luar daftar izin tidak dibaca, tidak ditampilkan, dan
 *     tidak dihapus diam-diam (penanganannya keputusan RS, lihat
 *     docs/security/HOSPITAL_BROWSER_TRANSCRIPT.md).
 *
 * Yang ditambal adalah prototipe, bukan `window.localStorage`, supaya rujukan
 * yang sudah dipegang modul lain sebelum penjaga terpasang ikut terjaga.
 */

export const KUNCI_SESI = 'panaceamed.session.v1'

/** Sesi pasien memuat identitas pasien (nama, tanggal lahir): cukup di memori. */
function sesiStaf(nilai: string): boolean {
  try {
    const role = (JSON.parse(nilai) as { account?: { role?: unknown } }).account?.role
    return typeof role === 'string' && role !== 'pasien'
  } catch {
    return false
  }
}

const SELALU = () => true

/** Satu-satunya kunci yang boleh bertahan di peramban RS. Menambah baris = keputusan privasi. */
export const KUNCI_DIIZINKAN: ReadonlyMap<string, (nilai: string) => boolean> = new Map([
  // Profil deployment dan sesi masuk.
  ['panacea.deployment_profile.v1', SELALU],
  ['pmd-token', SELALU],
  [KUNCI_SESI, sesiStaf],
  ['panacea.explicit_logout.v1', SELALU],
  ['pmd_google_client_id_v1', SELALU],
  // Preferensi tampilan; tidak menyebut pasien.
  ['pmd-lang', SELALU],
  ['pmd-theme', SELALU],
  ['pmd-text-scale', SELALU],
  ['pmd-reduced-motion', SELALU],
  ['pmd-simple-mode', SELALU],
  ['panacea.simpleStart.v1', SELALU],
  ['pmd-assistive-v2', SELALU],
  ['pmd_fab_posisi_v1', SELALU],
  ['pmd_baca_laju_v1', SELALU],
  ['panacea_contact_btn_pos_v2', SELALU],
  ['panacea_contact_btn_minimized_v1', SELALU],
  ['pmd-install-dismissed', SELALU],
  ['panacea_onboarded_v1', SELALU],
  ['panacea_assessment_prompt_v1', SELALU],
  ['pmd.folds', SELALU],
  ['pmd_sync_dismissed', SELALU],
  ['panacea:lightweight-mode', SELALU],
])

type Asli = {
  getItem: (k: string) => string | null
  setItem: (k: string, v: string) => void
  removeItem: (k: string) => void
  key: (i: number) => string | null
  panjang: () => number
}

let asliProto: { getItem: Storage['getItem']; setItem: Storage['setItem']; removeItem: Storage['removeItem']; clear: Storage['clear']; key: Storage['key']; length: PropertyDescriptor; indexedDB: PropertyDescriptor | undefined } | null = null
let memori = new WeakMap<object, Map<string, string>>()
let semuaMemori = new Set<Map<string, string>>()

function memoriUntuk(s: object): Map<string, string> {
  let m = memori.get(s)
  if (!m) {
    m = new Map()
    memori.set(s, m)
    semuaMemori.add(m)
  }
  return m
}

/** Akses langsung ke isi peramban, melewati penjaga. Hanya untuk menghitung salinan lama. */
export function penyimpananMentah(s: Storage): Asli {
  const a = asliProto
  if (!a) return { getItem: (k) => s.getItem(k), setItem: (k, v) => s.setItem(k, v), removeItem: (k) => s.removeItem(k), key: (i) => s.key(i), panjang: () => s.length }
  return {
    getItem: (k) => a.getItem.call(s, k),
    setItem: (k, v) => a.setItem.call(s, k, v),
    removeItem: (k) => a.removeItem.call(s, k),
    key: (i) => a.key.call(s, i),
    panjang: () => a.length.get!.call(s) as number,
  }
}

function bacaDiizinkan(s: Storage, k: string): string | null {
  const boleh = KUNCI_DIIZINKAN.get(k)
  if (!boleh) return null
  const v = penyimpananMentah(s).getItem(k)
  return v !== null && boleh(v) ? v : null
}

function kunciTerlihat(s: Storage): string[] {
  const keluar = [...memoriUntuk(s).keys()]
  for (const k of KUNCI_DIIZINKAN.keys()) if (!keluar.includes(k) && bacaDiizinkan(s, k) !== null) keluar.push(k)
  return keluar
}

export function penjagaTerpasang(): boolean {
  return asliProto !== null
}

/**
 * Pasang penjaga. Idempoten; tidak ada jalan di aplikasi untuk melepasnya.
 * Gagal tertutup: bila peramban menolak penambalan, fungsi ini melempar dan
 * aplikasi RS tidak dimulai, daripada berjalan sambil menulis data klinis ke disk.
 */
export function pasangPenjagaPenyimpananRs(): void {
  if (asliProto || typeof Storage === 'undefined') return
  const p = Storage.prototype
  asliProto = {
    getItem: p.getItem, setItem: p.setItem, removeItem: p.removeItem, clear: p.clear, key: p.key,
    length: Object.getOwnPropertyDescriptor(p, 'length')!,
    indexedDB: Object.getOwnPropertyDescriptor(globalThis, 'indexedDB'),
  }
  const pasang = (nama: string, value: unknown) => Object.defineProperty(p, nama, { configurable: true, enumerable: true, writable: true, value })
  pasang('getItem', function (this: Storage, kunci: string) {
    const k = String(kunci)
    return memoriUntuk(this).get(k) ?? bacaDiizinkan(this, k)
  })
  pasang('setItem', function (this: Storage, kunci: string, nilai: string) {
    const k = String(kunci)
    const v = String(nilai)
    const boleh = KUNCI_DIIZINKAN.get(k)
    if (boleh?.(v)) {
      memoriUntuk(this).delete(k)
      penyimpananMentah(this).setItem(k, v)
      return
    }
    // Kunci yang diizinkan tetapi isinya tidak (sesi pasien): salinan di disk ikut dibuang.
    if (boleh) penyimpananMentah(this).removeItem(k)
    memoriUntuk(this).set(k, v)
  })
  pasang('removeItem', function (this: Storage, kunci: string) {
    const k = String(kunci)
    memoriUntuk(this).delete(k)
    if (KUNCI_DIIZINKAN.has(k)) penyimpananMentah(this).removeItem(k)
  })
  pasang('clear', function (this: Storage) {
    memoriUntuk(this).clear()
    for (const k of KUNCI_DIIZINKAN.keys()) penyimpananMentah(this).removeItem(k)
  })
  pasang('key', function (this: Storage, i: number) {
    return kunciTerlihat(this)[i] ?? null
  })
  Object.defineProperty(p, 'length', { configurable: true, enumerable: true, get(this: Storage) { return kunciTerlihat(this).length } })
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: undefined })
  if (p.setItem === asliProto.setItem || typeof indexedDB !== 'undefined') {
    throw new Error('hospital browser storage guard could not be installed')
  }
}

let sesiKe = 0

/** Penanda sesi pengguna di tab ini. Hanya berubah di mode RS, saat sesi berakhir. */
export function penandaSesiRs(): number {
  return sesiKe
}

/** Sesi berakhir di mode RS: buang semua isi sementara supaya pengguna berikutnya mulai kosong. */
export function akhiriSesiRs(): void {
  sesiKe += 1
  for (const m of semuaMemori) m.clear()
}

/**
 * Penyimpan yang hanya berlaku untuk sesi saat ini. Pengiriman milik pengguna lama
 * yang baru gagal setelah ia keluar tidak boleh mengantre di sesi pengguna baru.
 */
export function penyimpanSesiIni(s: Pick<Storage, 'getItem' | 'setItem'>): Pick<Storage, 'getItem' | 'setItem'> {
  const sesi = sesiKe
  return {
    getItem: (k) => (sesi === sesiKe ? s.getItem(k) : null),
    setItem: (k, v) => { if (sesi === sesiKe) s.setItem(k, v) },
  }
}

/**
 * Pengirim yang berhenti begitu login berganti. Kuras antrean mengirim satu per satu; bila dokter A keluar dan dokter B masuk
 * di tengahnya, sisa catatan A akan dikirim dengan sesi B dan ditandatangani server atas nama B. Galatnya TypeError, sama
 * seperti jaringan putus: kuras berhenti dan sisanya tidak dibuang.
 */
export function kirimSelamaLogin<O, R>(kirim: (op: O) => Promise<R>, penanda: () => number): (op: O) => Promise<R> {
  const awal = penanda()
  return (op) => (awal === penanda() ? kirim(op) : Promise.reject(new TypeError('Signed-in account changed before this was sent.')))
}

/** Untuk uji saja: kembalikan prototipe asli dan lupakan memori proses ini. */
export function _lepasPenjagaUntukUji(): void {
  if (asliProto) {
    const p = Storage.prototype
    for (const n of ['getItem', 'setItem', 'removeItem', 'clear', 'key'] as const) Object.defineProperty(p, n, { configurable: true, enumerable: true, writable: true, value: asliProto[n] })
    Object.defineProperty(p, 'length', asliProto.length)
    if (asliProto.indexedDB) Object.defineProperty(globalThis, 'indexedDB', asliProto.indexedDB)
    else delete (globalThis as Record<string, unknown>).indexedDB
  }
  asliProto = null
  memori = new WeakMap()
  semuaMemori = new Set()
}
