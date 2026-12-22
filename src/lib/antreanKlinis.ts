// Antrean sinkron untuk tulisan klinis (pasien, rekam AI-EMR, vital, penunjang, edukasi).
//
// Sebelumnya setiap tulisan ke server memakai `.catch(() => {})`: bila gagal,
// klinisi tidak diberi tahu dan mengira catatan tersimpan. Sekarang:
// - setiap tulisan masuk antrean dulu, lalu dikirim BERURUTAN satu per satu: versi lama tidak
//   pernah tiba setelah versi baru, dan pasien baru dibuat sebelum vitalnya;
// - BELUM ADA PUTUSAN (jaringan putus, sesi habis/berganti, server sibuk atau mati) → tetap diantre;
// - PENOLAKAN server (mis. 403 tanpa akses, 400) → tidak diantre (mengirim ulang
//   tidak mengubahnya), ditampilkan sebagai galat;
// - tulisan hanya dikirim oleh akun penulisnya: server mencap tanda tangan dari sesi pengirim;
// - simpan rekam/edukasi (upsert) untuk pasien yang sama menggantikan versi antre
//   yang lebih lama; tambah vital/penunjang/pasien dideduplikasi server per id.
import { galatSementara, galatServer } from './galatApi.ts'

export type JenisOperasi = 'patient' | 'vital' | 'supportive' | 'record' | 'education'
export interface OperasiKlinis {
  opId: string; jenis: JenisOperasi; patientId: string; payload: unknown; dibuat: string
  /** Id akun penulis. Kosong hanya pada antrean yang dibuat sebelum penulis dicatat. */
  akun?: string
}
export interface Penyimpan { getItem(k: string): string | null; setItem(k: string, v: string): void }
export type Kirim = (op: OperasiKlinis) => Promise<unknown>
export type TerimaBalasan = (op: OperasiKlinis, hasil: unknown) => void

export const KUNCI_ANTREAN_KLINIS = 'pmd_antrean_klinis_v1'
export const KUNCI_GALAT_KLINIS = 'pmd_galat_klinis_v1'
export const PERISTIWA_SINKRON = 'panacea:sinkron-klinis'
const UPSERT: readonly JenisOperasi[] = ['record', 'education']

export function bacaAntrean(s: Penyimpan): OperasiKlinis[] {
  try { const v = JSON.parse(s.getItem(KUNCI_ANTREAN_KLINIS) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] }
}
const tulis = (s: Penyimpan, a: OperasiKlinis[]) => s.setItem(KUNCI_ANTREAN_KLINIS, JSON.stringify(a))

const tanpaVersiLama = (s: Penyimpan, op: OperasiKlinis) =>
  bacaAntrean(s).filter((x) => !(UPSERT.includes(op.jenis) && x.jenis === op.jenis && x.patientId === op.patientId && x.akun === op.akun))

export function antrekan(s: Penyimpan, op: OperasiKlinis): void {
  tulis(s, [...tanpaVersiLama(s, op), op])
}

export interface AkunPengirim { id: string; email: string }
/** Id sesi lokal (tanpa verifikasi server) untuk sebuah email. */
export const idAkunLokal = (email: string) => `local:${encodeURIComponent(email.trim().toLowerCase())}`
/**
 * Tulisan yang hanya boleh dikirim setelah seseorang menyatakan ia penulisnya: antrean lama tanpa penulis, atau tulisan dari
 * sesi lokal dengan email yang sama. Sesi lokal tidak diverifikasi server (siapa pun bisa mengetik email itu).
 */
const perluPengakuan = (op: OperasiKlinis, akun: AkunPengirim) =>
  op.akun !== akun.id && (!op.akun || op.akun === idAkunLokal(akun.email))

/** Antrean dilihat dari akun yang sedang masuk; tulisan akun lain hanya dihitung, tidak dibuka. */
export function ringkasAntrean(s: Penyimpan, akun: AkunPengirim | null): { milik: number; akunLain: number; perluDiakui: number } {
  const semua = bacaAntrean(s)
  const milik = akun ? semua.filter((x) => x.akun === akun.id).length : 0
  const perluDiakui = akun ? semua.filter((x) => perluPengakuan(x, akun)).length : 0
  return { milik, perluDiakui, akunLain: semua.length - milik - perluDiakui }
}

/** Akun ini menyatakan dirinya penulis tulisan yang menunggu pengakuan. Tulisan akun lain tidak tersentuh. */
export function akuiAntrean(s: Penyimpan, akun: AkunPengirim): void {
  tulis(s, bacaAntrean(s).map((x) => (perluPengakuan(x, akun) ? { ...x, akun: akun.id } : x)))
}

export interface GalatKlinis { pesan: string; waktu: string; akun?: string }
export function catatGalat(s: Penyimpan, pesan: string | null, akun?: string): void {
  s.setItem(KUNCI_GALAT_KLINIS, pesan ? JSON.stringify({ pesan, waktu: new Date().toISOString(), akun }) : '')
}
export function bacaGalat(s: Penyimpan): GalatKlinis | null {
  try { const v = s.getItem(KUNCI_GALAT_KLINIS); return v ? JSON.parse(v) : null } catch { return null }
}
const catatPenolakan = (s: Penyimpan, op: OperasiKlinis, e: unknown, tambahan = '') =>
  catatGalat(s, `${op.jenis} for ${op.patientId}: ${(e as Error).message}${tambahan}`, op.akun)

export type HasilKirim = 'terkirim' | 'diantre' | 'ditolak'
const menunggu = new Map<string, (hasil: HasilKirim) => void>()
let giliran: Promise<unknown> = Promise.resolve()
/** Satu pengiriman pada satu waktu: dua kuras bersamaan dapat membuat versi lama tiba setelah versi baru. */
function bergiliran<T>(kerja: () => Promise<T>): Promise<T> {
  const hasil = giliran.then(kerja)
  giliran = hasil.catch(() => undefined)
  return hasil
}

export async function kirimAtauAntre(s: Penyimpan, op: OperasiKlinis, kirim: Kirim, terima?: TerimaBalasan): Promise<HasilKirim> {
  try { antrekan(s, op) } catch {
    // Penyimpanan peramban penuh: tidak ada cadangan lokal, jadi kirim sekarang dan laporkan bila gagal.
    return bergiliran(async () => {
      try { const hasil = await kirim(op); tulis(s, tanpaVersiLama(s, op)); terima?.(op, hasil); return 'terkirim' } catch (e) {
        catatPenolakan(s, op, e, ' (not saved on this device either: storage is full)')
        return 'ditolak'
      }
    })
  }
  let akhir = 'diantre' as HasilKirim
  menunggu.set(op.opId, (hasil) => { akhir = hasil })
  try { await kurasAntrean(s, kirim, terima, op.akun) } finally { menunggu.delete(op.opId) }
  return akhir
}

/** Kirim antrean milik `akun` berurutan. Berhenti saat sesi/jaringan putus atau server dua kali gagal; penolakan dibuang & dicatat. */
export function kurasAntrean(s: Penyimpan, kirim: Kirim, terima?: TerimaBalasan, akun?: string): Promise<{ terkirim: number; ditolak: number; sisa: number }> {
  return bergiliran(async () => {
    const milik = () => bacaAntrean(s).filter((x) => x.akun === akun)
    const tertahan = new Set<string>()
    let terkirim = 0, ditolak = 0, gagalServer = 0
    for (const op of milik()) {
      if (tertahan.has(op.patientId)) continue
      try { const hasil = await kirim(op); terima?.(op, hasil); terkirim++; menunggu.get(op.opId)?.('terkirim') } catch (e) {
        if (galatSementara(e)) {
          // 5xx bisa khusus untuk tulisan ini: pasien lain tetap dicoba, tetapi urutan untuk pasien ini dijaga.
          if (!galatServer(e) || ++gagalServer >= 2) break
          tertahan.add(op.patientId)
          continue
        }
        ditolak++; catatPenolakan(s, op, e); menunggu.get(op.opId)?.('ditolak')
      }
      tulis(s, bacaAntrean(s).filter((x) => x.opId !== op.opId))
    }
    return { terkirim, ditolak, sisa: milik().length }
  })
}
