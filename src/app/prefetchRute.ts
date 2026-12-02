// Prefetch chunk rute sebelum menunya dibuka.
//
// KENAPA ADA. Tiap menu di aplikasi ini adalah chunk lazy tersendiri (127
// rute), service worker sengaja tidak meng-cache apa pun (lihat public/sw.js),
// dan tidak ada satu pun petunjuk prefetch di index.html. Akibatnya setiap menu
// yang belum pernah dibuka membayar satu perjalanan jaringan dingin tepat pada
// saat pengguna sudah menekan tombolnya -- jeda itu persis yang dirasakan
// sebagai "lemot tiap pindah menu".
//
// Yang dilakukan di sini hanya memindahkan unduhan itu lebih awal, ke saat
// jari masih bergerak menuju tautan (pointer masuk / fokus keyboard / sentuhan
// dimulai). Tidak ada perubahan perilaku navigasi: rute tetap dimuat lewat
// React.lazy seperti biasa, prefetch hanya menghangatkan cache modul peramban.
//
// Fail-closed: href yang tidak dikenal TIDAK memicu unduhan apa pun, dan
// pemuat tidak pernah dipanggil dua kali.
import { PETA_PREFETCH_RUTE, type PemuatRute } from './petaPrefetchRute.gen'

export type HasilPrefetch =
  | 'dimuat' // pemuat dipanggil pada panggilan ini
  | 'duplikat' // sudah pernah dimuat; pemuat tidak dipanggil lagi
  | 'tak-dikenal' // path valid tetapi bukan rute yang punya chunk
  | 'tak-valid' // bukan tautan rute internal sama sekali
  | 'hemat-data' // pengguna meminta hemat data; prefetch dimatikan

/**
 * Ambil path rute dari sebuah href.
 *
 * Aplikasi ini memakai HashRouter, jadi rute internal selalu hidup setelah
 * tanda pagar: `#/emr`, `/#/emr`, atau URL penuh yang berakhir `#/emr`. Path
 * tanpa pagar (`/emr`) BUKAN rute di sini -- itu permintaan dokumen, dan
 * memperlakukannya sebagai rute akan mengunduh chunk untuk tautan yang
 * sebenarnya meninggalkan aplikasi.
 */
export function pathDariHref(href: unknown): string | null {
  if (typeof href !== 'string') return null
  const pagar = href.indexOf('#')
  if (pagar < 0) return null
  let path = href.slice(pagar + 1)
  if (!path.startsWith('/')) return null
  // Buang query dan pagar bersarang; keduanya tidak memilih chunk.
  const potong = path.search(/[?#]/)
  if (potong >= 0) path = path.slice(0, potong)
  // Normalkan garis miring di ujung, kecuali akar.
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path
}

export interface OpsiPrefetcher {
  peta?: Readonly<Record<string, PemuatRute>>
  /** Pengguna meminta hemat data; tidak ada prefetch yang boleh berjalan. */
  hematData?: boolean
  /** Catatan rute yang sudah dihangatkan; disuntikkan supaya uji deterministik. */
  sudah?: Set<string>
}

export interface Prefetcher {
  /** Hangatkan chunk untuk satu path rute. Tidak pernah melempar. */
  prefetchPath(path: unknown): HasilPrefetch
  /** Hangatkan chunk dari href sebuah tautan. Tidak pernah melempar. */
  prefetchHref(href: unknown): HasilPrefetch
  /** Path yang sudah dihangatkan, untuk pemeriksaan. */
  sudahDimuat(): readonly string[]
}

export function buatPrefetcher(opsi: OpsiPrefetcher = {}): Prefetcher {
  const peta = opsi.peta ?? PETA_PREFETCH_RUTE
  const sudah = opsi.sudah ?? new Set<string>()
  const hematData = opsi.hematData === true

  const prefetchPath = (path: unknown): HasilPrefetch => {
    if (typeof path !== 'string' || !path.startsWith('/')) return 'tak-valid'
    if (hematData) return 'hemat-data'
    // Satu aturan yang menyaring semuanya: hanya nilai yang benar-benar fungsi
    // yang boleh dipanggil. Kunci selalu diawali garis miring, jadi pencarian
    // ini tidak pernah bisa menyentuh properti bawaan Object; nilai bukan-fungsi
    // dari peta yang cacat tetap ditolak di sini, bukan dipanggil lalu meledak.
    const pemuat = peta[path]
    if (typeof pemuat !== 'function') return 'tak-dikenal'
    if (sudah.has(path)) return 'duplikat'
    sudah.add(path)
    try {
      // Kegagalan unduhan diabaikan dengan sengaja: ini hanya penghangat cache.
      // Rute yang sama akan dimuat ulang lewat React.lazy saat benar-benar
      // dibuka, dan di situlah galatnya ditangani RouteErrorBoundary.
      void Promise.resolve(pemuat()).catch(() => undefined)
    } catch {
      /* pemuat sinkron yang melempar tidak boleh menjatuhkan navigasi */
    }
    return 'dimuat'
  }

  return {
    prefetchPath,
    prefetchHref: (href) => {
      const path = pathDariHref(href)
      if (path === null) return 'tak-valid'
      return prefetchPath(path)
    },
    sudahDimuat: () => [...sudah],
  }
}

/** Apakah pengguna/perangkat meminta hemat data. */
export function hematDataAktif(nav: unknown): boolean {
  const koneksi = (nav as { connection?: { saveData?: unknown } } | null)?.connection
  return koneksi?.saveData === true
}

export interface OpsiPasang {
  dokumen: Document
  prefetcher: Prefetcher
}

/**
 * Pasang satu pendengar terdelegasi untuk seluruh dokumen.
 *
 * Satu pendengar, bukan satu per tautan: rute dijangkau dari Shell, Beranda,
 * pencarian, dan kartu di dalam halaman. Menambahkan prop ke tiap tautan akan
 * terlewat di sebagian tempat dan melenceng seiring waktu; delegasi menangkap
 * semuanya, termasuk tautan yang dirender nanti.
 */
export function pasangPrefetchTautan({ dokumen, prefetcher }: OpsiPasang): () => void {
  const tangani = (e: Event) => {
    const target = e.target
    if (!target || typeof (target as Element).closest !== 'function') return
    const tautan = (target as Element).closest('a[href]')
    if (!tautan) return
    prefetcher.prefetchHref(tautan.getAttribute('href'))
  }

  const opsi = { passive: true, capture: true } as const
  dokumen.addEventListener('pointerover', tangani, opsi)
  dokumen.addEventListener('focusin', tangani, opsi)
  dokumen.addEventListener('touchstart', tangani, opsi)

  return () => {
    dokumen.removeEventListener('pointerover', tangani, opsi)
    dokumen.removeEventListener('focusin', tangani, opsi)
    dokumen.removeEventListener('touchstart', tangani, opsi)
  }
}

/**
 * Hangatkan sejumlah kecil rute yang paling sering dipakai perangkat ini,
 * saat utas utama sedang senggang.
 *
 * Dibatasi sengaja: menghangatkan semua 127 rute akan menukar jeda navigasi
 * dengan badai unduhan yang justru memperlambat muat pertama.
 */
export function prefetchSaatSenggang(
  prefetcher: Prefetcher,
  pathTerurut: readonly string[],
  batas = 6,
  jadwalkan: (cb: () => void) => void = (cb) => void setTimeout(cb, 1200),
): void {
  if (batas <= 0 || pathTerurut.length === 0) return
  jadwalkan(() => {
    let dimuat = 0
    for (const path of pathTerurut) {
      if (dimuat >= batas) break
      if (prefetcher.prefetchPath(path) === 'dimuat') dimuat += 1
    }
  })
}
