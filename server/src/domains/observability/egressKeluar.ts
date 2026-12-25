// Penghitung lalu lintas keluar yang DIPRAKARSAI SERVER (fetch ke vendor), per host.
//
// Mengapa: 5,4 GB dari kuota Render Oktober 2026 sebagian besar bukan dari HTTP masuk, dan sumber
// dominannya belum terbukti. Tanpa angka per integrasi, mengoptimalkan hanya menebak.
// Yang dicatat hanya host, jumlah panggilan, byte badan permintaan yang diketahui, dan status galat.
// Tidak pernah: path, query (bisa memuat kunci), header, badan.
export interface EgressHost { host: string; panggilan: number; bytesBadan: number; badanTakDiketahui: number; galat: number; ditolak?: number }

// ── Kebijakan keluar per profil penerapan (P0 rumah sakit, 2026-12-14) ─────────────────────────────
// Profil 'public' (default) tidak dibatasi. Profil lain (mis. 'hospital') DITOLAK SECARA BAWAAN: server
// hanya boleh menghubungi loopback dan host yang tercantum eksplisit di PANACEA_EGRESS_ALLOWLIST
// (dipisah koma; nama host atau host:port; tanpa wildcard). Penolakan terjadi SEBELUM koneksi dibuka,
// jadi tidak ada byte yang keluar; yang dicatat hanya host dan jumlah. Ini lapisan aplikasi: pembatasan
// keluar di tingkat jaringan tetap tanggung jawab TI rumah sakit dan harus dibuktikan terpisah.
export type IzinEgress = (host: string) => boolean
export const GALAT_EGRESS_DITOLAK = 'egress_blocked_by_deployment_profile'
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]', '::1'])
const POLA_HOST = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/

export function profilPublik(env: Readonly<Record<string, string | undefined>>): boolean {
  return (env.PANACEA_DEPLOYMENT_PROFILE ?? 'public') === 'public'
}
export function kebijakanEgressProfil(env: Readonly<Record<string, string | undefined>>): IzinEgress | null {
  if (profilPublik(env)) return null
  const izin = new Set((env.PANACEA_EGRESS_ALLOWLIST ?? '').split(',').map((h) => h.trim().toLowerCase()).filter((h) => POLA_HOST.test(h)))
  return (host: string) => {
    const h = host.trim().toLowerCase()
    const tanpaPort = h.startsWith('[') ? h.slice(0, h.indexOf(']') + 1) : h.replace(/:\d{1,5}$/, '')
    return LOOPBACK.has(tanpaPort) || izin.has(h) || izin.has(tanpaPort)
  }
}
/** Host dari URI MongoDB (tanpa kredensial/path); [] bila tak terbaca. */
export function hostMongo(uri: string): string[] {
  const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?#]+)/i.exec(uri.trim())
  return m ? m[1]!.split(',').map((h) => h.trim()).filter(Boolean) : []
}
/** Profil non-publik: penyimpanan di luar loopback/daftar izin ditolak sebelum koneksi. */
export function periksaPenyimpananKeluar(env: Readonly<Record<string, string | undefined>>, uri: string): void {
  const izin = kebijakanEgressProfil(env)
  if (!izin) return
  const host = hostMongo(uri)
  if (host.length === 0 || !host.every(izin)) throw new Error(`${GALAT_EGRESS_DITOLAK}:storage`)
}

const MAKS_HOST = 100
const per = new Map<string, EgressHost>()

export function aturUlangEgressKeluar() { per.clear() }
export function ringkasanEgressKeluar(top = 8): EgressHost[] {
  return [...per.values()].sort((a, b) => b.bytesBadan - a.bytesBadan || b.panggilan - a.panggilan).slice(0, Math.max(0, top))
}

function hostDari(input: unknown): string {
  try {
    const u = typeof input === 'string' ? input : input instanceof URL ? input.href : (input as { url?: string })?.url ?? ''
    return new URL(u).host.toLowerCase() || '(tak dikenal)'
  } catch { return '(tak dikenal)' }
}
/** Ukuran badan bila dapat diketahui tanpa membaca stream; null = tidak diketahui (bukan nol). */
export function ukuranBadan(body: unknown): number | null {
  if (body == null) return 0
  if (typeof body === 'string') return Buffer.byteLength(body)
  if (body instanceof Uint8Array) return body.byteLength
  if (body instanceof ArrayBuffer) return body.byteLength
  if (body instanceof URLSearchParams) return Buffer.byteLength(body.toString())
  return null
}

const MAKS_ALIHAN = 5
const ASAL_SENSITIF = ['authorization', 'cookie', 'proxy-authorization']

/**
 * Alihan (3xx) diikuti di sini, bukan oleh runtime: runtime mengikuti alihan ke host mana pun, termasuk mengirim ulang
 * badan permintaan (307/308), sehingga host yang diizinkan bisa meneruskan data ke host yang tidak diizinkan.
 * Setiap lompatan lewat `langkah`, jadi diperiksa kebijakan yang sama SEBELUM koneksinya dibuka.
 */
async function ikutiAlihan(langkah: typeof fetch, input: Parameters<typeof fetch>[0], init: Parameters<typeof fetch>[1]): Promise<Response> {
  const mode = init?.redirect ?? (input instanceof Request ? input.redirect : 'follow')
  if (mode !== 'follow') return langkah(input, init)
  const asal = input instanceof Request ? input : null
  let url = asal ? asal.url : String(input)
  let sekarang: RequestInit = { ...init, redirect: 'manual' }
  let r = await langkah(input, sekarang)
  for (let n = 0; [301, 302, 303, 307, 308].includes(r.status) && r.headers.get('location'); n++) {
    if (n >= MAKS_ALIHAN) throw new Error('egress_too_many_redirects')
    const tujuan = new URL(r.headers.get('location')!, url)
    const metode = (sekarang.method ?? asal?.method ?? 'GET').toUpperCase()
    const kepala = new Headers(sekarang.headers ?? asal?.headers)
    const jadiGet = (r.status === 303 && metode !== 'HEAD') || (r.status < 303 && metode === 'POST')
    // Badan dari objek Request atau stream sudah terpakai dan tidak bisa dikirim ulang.
    if (!jadiGet && (sekarang.body instanceof ReadableStream || (asal?.body && sekarang.body == null))) throw new Error('egress_redirect_body_not_replayable')
    if (jadiGet) for (const h of ['content-type', 'content-length', 'content-encoding']) kepala.delete(h)
    if (tujuan.origin !== new URL(url).origin) for (const h of ASAL_SENSITIF) kepala.delete(h)
    await r.body?.cancel()
    sekarang = { ...sekarang, method: jadiGet ? 'GET' : metode, headers: kepala, body: jadiGet ? undefined : sekarang.body, signal: sekarang.signal ?? asal?.signal }
    url = tujuan.href
    r = await langkah(url, sekarang)
  }
  return r
}

export function bungkusFetch(asli: typeof fetch, izin: IzinEgress | null = null): typeof fetch {
  const langkah = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const host = hostDari(input)
    const kunci = per.has(host) || per.size < MAKS_HOST ? host : '(lainnya)'
    const e = per.get(kunci) ?? { host: kunci, panggilan: 0, bytesBadan: 0, badanTakDiketahui: 0, galat: 0 }
    per.set(kunci, e)
    if (izin && !izin(host)) { e.ditolak = (e.ditolak ?? 0) + 1; throw new Error(GALAT_EGRESS_DITOLAK) }
    e.panggilan++
    const b = ukuranBadan(init?.body)
    if (b === null) e.badanTakDiketahui++; else e.bytesBadan += b
    try {
      const r = await asli(input, init)
      if (!r.ok) e.galat++
      return r
    } catch (err) { e.galat++; throw err }
  }) as typeof fetch
  // Profil publik tidak dibatasi dan tidak berubah.
  return izin ? ((input, init) => ikutiAlihan(langkah, input, init)) as typeof fetch : langkah
}
