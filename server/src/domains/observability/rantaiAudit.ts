// Jejak audit yang bisa dibuktikan tidak diubah (tamper-evident), arahan keamanan XVIII.
//
// Setiap butir audit disegel dengan HMAC-SHA256 atas isinya DAN segel butir sebelumnya (rantai). Mengubah,
// menyisipkan atau menghapus butir di tengah memutus rantai dan terdeteksi oleh verifikasiRantaiAudit.
// Kunci HMAC berasal dari AUDIT_CHAIN_KEY (atau diturunkan dari JWT_SECRET bila kosong), jadi orang yang hanya
// punya akses tulis ke basis data tidak bisa menghitung ulang rantai yang sah.
//
// Batas yang disengaja (didokumentasikan, bukan disembunyikan):
//  - Memotong butir TERBARU tidak terdeteksi tanpa jangkar luar (kepala rantai yang dicatat di tempat lain).
//  - Butir lama tanpa segel (sebelum fitur ini) dihitung sebagai "tanpa segel", tidak diverifikasi.
//  - Butir yang disegel kunci lama (setelah rotasi) hanya diperiksa keterkaitannya, tidak isinya.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'

export interface ButirAudit { id: string; at: string; userId: string; userEmail?: string; action: string; target?: string; prev?: string; h?: string; k?: string }
export interface KunciRantai { kunci: Buffer; kid: string }

export function kunciRantaiAudit(env: Readonly<Record<string, string | undefined>>): KunciRantai | null {
  const bahan = env.AUDIT_CHAIN_KEY?.trim() || env.JWT_SECRET?.trim()
  if (!bahan) return null
  const kunci = createHmac('sha256', bahan).update('panacea-audit-chain-v1').digest()
  return { kunci, kid: createHash('sha256').update(kunci).digest('hex').slice(0, 12) }
}

const isiKanonik = (e: ButirAudit, prev: string) =>
  JSON.stringify([e.id, e.at, e.userId, e.userEmail ?? '', e.action, e.target ?? '', prev])

export function segelAudit(e: ButirAudit, prev: string | undefined, k: KunciRantai): { prev: string; h: string; k: string } {
  const p = prev ?? ''
  return { prev: p, h: createHmac('sha256', k.kunci).update(isiKanonik(e, p)).digest('hex'), k: k.kid }
}

export interface HasilVerifikasi {
  ok: boolean
  diperiksa: number
  tanpaSegel: number
  kunciLama: number
  /** Indeks (terbaru = 0) butir pertama yang memutus rantai, bila ada. */
  rusakPada?: number
  alasan?: 'hash_mismatch' | 'link_broken' | 'unsealed_after_chain'
  kepala?: string
}

/** entri: urutan TERBARU dulu (seperti penyimpanan). Tidak pernah mengembalikan isi butir. */
export function verifikasiRantaiAudit(entri: readonly ButirAudit[], k: KunciRantai | null): HasilVerifikasi {
  let tanpaSegel = 0, kunciLama = 0, diperiksa = 0
  let hSebelum: string | undefined
  let sudahBerantai = false
  for (let i = entri.length - 1; i >= 0; i--) {
    const e = entri[i]!
    if (!e.h) {
      if (sudahBerantai) return { ok: false, diperiksa, tanpaSegel, kunciLama, rusakPada: i, alasan: 'unsealed_after_chain' }
      tanpaSegel++
      continue
    }
    // Butir bersegel tertua di jendela ini boleh menunjuk ke butir yang sudah diarsipkan.
    if (sudahBerantai && e.prev !== hSebelum) return { ok: false, diperiksa, tanpaSegel, kunciLama, rusakPada: i, alasan: 'link_broken' }
    if (k && e.k === k.kid) {
      const harus = createHmac('sha256', k.kunci).update(isiKanonik(e, e.prev ?? '')).digest('hex')
      const a = Buffer.from(harus, 'hex'), b = Buffer.from(String(e.h), 'hex')
      if (a.length !== b.length || !timingSafeEqual(a, b)) return { ok: false, diperiksa, tanpaSegel, kunciLama, rusakPada: i, alasan: 'hash_mismatch' }
    } else kunciLama++
    diperiksa++
    sudahBerantai = true
    hSebelum = e.h
  }
  return { ok: true, diperiksa, tanpaSegel, kunciLama, ...(hSebelum ? { kepala: hSebelum } : {}) }
}
